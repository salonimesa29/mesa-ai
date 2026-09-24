import difflib
import json
import os
import re
import uuid
from collections import OrderedDict

from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request

load_dotenv()

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.6-flash").strip()
MAX_FILE_SIZE = 20 * 1024 * 1024  # 20MB
MAX_CACHED_MATERIALS = 20

ALLOWED_EXTENSIONS = {"pdf", "jpg", "jpeg", "png", "txt", "docx", "pptx"}
INLINE_MIME_TYPES = {
    "pdf": "application/pdf",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
}

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_FILE_SIZE

# In-memory cache of uploaded material so "regenerate" can reuse it without
# re-uploading. Fine for a local, single-user tool; evicts oldest on overflow.
MATERIALS = OrderedDict()

_genai_model = None
if GEMINI_API_KEY:
    import google.generativeai as genai

    genai.configure(api_key=GEMINI_API_KEY)
    _genai_model = genai.GenerativeModel(GEMINI_MODEL)


class UserFacingError(Exception):
    """An error whose message is safe to show directly on the page."""


def store_material(material):
    material_id = uuid.uuid4().hex
    MATERIALS[material_id] = material
    while len(MATERIALS) > MAX_CACHED_MATERIALS:
        MATERIALS.popitem(last=False)
    return material_id


def extract_text_from_docx(file_bytes):
    import io

    from docx import Document

    doc = Document(io.BytesIO(file_bytes))
    parts = [p.text for p in doc.paragraphs if p.text and p.text.strip()]
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                if cell.text and cell.text.strip():
                    parts.append(cell.text)
    return "\n".join(parts)


def extract_text_from_pptx(file_bytes):
    import io

    from pptx import Presentation

    prs = Presentation(io.BytesIO(file_bytes))
    parts = []
    for slide_index, slide in enumerate(prs.slides, start=1):
        slide_parts = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                text = shape.text_frame.text
                if text and text.strip():
                    slide_parts.append(text)
            if shape.has_table:
                for row in shape.table.rows:
                    for cell in row.cells:
                        if cell.text and cell.text.strip():
                            slide_parts.append(cell.text)
        if slide_parts:
            parts.append(f"Slide {slide_index}:\n" + "\n".join(slide_parts))
    return "\n\n".join(parts)


def build_material_from_upload(file_storage):
    filename = file_storage.filename or "upload"
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    if ext not in ALLOWED_EXTENSIONS:
        raise UserFacingError(
            "Unsupported file type. Please upload one of: PDF, JPG, JPEG, PNG, "
            "TXT, DOCX, or PPTX."
        )

    file_bytes = file_storage.read()
    if not file_bytes:
        raise UserFacingError("The uploaded file appears to be empty.")
    if len(file_bytes) > MAX_FILE_SIZE:
        raise UserFacingError("That file is larger than the 20MB limit. Please upload a smaller file.")

    if ext in INLINE_MIME_TYPES:
        return {
            "kind": "inline",
            "mime_type": INLINE_MIME_TYPES[ext],
            "data": file_bytes,
            "filename": filename,
        }

    if ext == "txt":
        try:
            text = file_bytes.decode("utf-8")
        except UnicodeDecodeError:
            text = file_bytes.decode("latin-1", errors="replace")
    elif ext == "docx":
        try:
            text = extract_text_from_docx(file_bytes)
        except Exception:
            raise UserFacingError("Couldn't read that DOCX file. It may be corrupted or password-protected.")
    elif ext == "pptx":
        try:
            text = extract_text_from_pptx(file_bytes)
        except Exception:
            raise UserFacingError("Couldn't read that PPTX file. It may be corrupted or password-protected.")
    else:
        raise UserFacingError("Unsupported file type.")

    if not text or not text.strip():
        raise UserFacingError("No readable text content was found in this file.")

    return {"kind": "text", "text": text, "filename": filename}


PROMPT_INSTRUCTIONS = """You are an expert study assistant. Carefully read the attached study \
material and respond with a single JSON object shaped exactly like this:

{{
  "summary": {{
    "paragraph": "a concise one-paragraph summary of the material",
    "key_points": ["3 to 5 short key bullet points"]
  }},
  "questions": [
    {{
      "question": "question text",
      "options": ["option A text", "option B text", "option C text", "option D text"],
      "correct_answer": "the exact text of the correct option, copied verbatim from options",
      "explanation": "one sentence explaining why that answer is correct"
    }}
  ]
}}

Rules:
- "questions" must contain exactly 5 items.
- Each question must have exactly 4 options.
- "correct_answer" must exactly match one of that question's 4 option strings, \
character for character, with no letter prefix such as "A)" or "(B)".
- Base every question strictly on the content of the provided material.
- Return ONLY the JSON object. No markdown code fences, no commentary.{difficulty_clause}"""

HARDER_CLAUSE = (
    " Make these questions noticeably harder than a typical first pass: test "
    "application, analysis, and nuance rather than simple recall, and avoid "
    "trivially easy recall questions."
)


def build_prompt(harder=False):
    return PROMPT_INSTRUCTIONS.format(difficulty_clause=HARDER_CLAUSE if harder else "")


def normalize_text(value):
    if value is None:
        return ""
    text = str(value).strip()
    # Strip leading letter-choice prefixes like "A)", "(B)", "C:", "D." , "a -"
    text = re.sub(r"^\(?\s*[A-Da-d]\s*[\)\.\:\-]\s*", "", text)
    text = text.strip().strip("\"'").strip()
    text = text.rstrip(".").strip()
    text = re.sub(r"\s+", " ", text)
    return text.lower()


def resolve_correct_answer(correct_answer, options):
    """Map a possibly-mangled correct_answer onto one of the exact option strings."""
    norm_options = [normalize_text(o) for o in options]
    norm_correct = normalize_text(correct_answer)

    if norm_correct in norm_options:
        return options[norm_options.index(norm_correct)]

    bare = re.sub(r"[\(\)\.\:]", "", str(correct_answer).strip().strip("\"'").strip().rstrip(".")).strip().lower()
    if len(bare) == 1 and bare in "abcd":
        idx = ord(bare) - ord("a")
        if 0 <= idx < len(options):
            return options[idx]

    for i, opt in enumerate(norm_options):
        if norm_correct and opt and (norm_correct in opt or opt in norm_correct):
            return options[i]

    close = difflib.get_close_matches(norm_correct, norm_options, n=1, cutoff=0.0)
    if close:
        return options[norm_options.index(close[0])]

    return options[0]


def parse_gemini_json(raw_text):
    text = raw_text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\n?", "", text)
        text = re.sub(r"```\s*$", "", text)
        text = text.strip()
    return json.loads(text)


def validate_and_normalize_payload(data):
    summary = data.get("summary")
    questions = data.get("questions")
    if not isinstance(summary, dict) or not isinstance(questions, list):
        raise UserFacingError("Gemini returned an unexpected response format. Please try again.")

    paragraph = str(summary.get("paragraph", "")).strip()
    key_points = [str(p).strip() for p in summary.get("key_points", []) if str(p).strip()]
    if not paragraph:
        raise UserFacingError("Gemini returned an unexpected response format. Please try again.")

    clean_questions = []
    for q in questions:
        if not isinstance(q, dict):
            continue
        question_text = str(q.get("question", "")).strip()
        options = [str(o).strip() for o in q.get("options", [])]
        explanation = str(q.get("explanation", "")).strip()
        correct_raw = q.get("correct_answer", "")
        if not question_text or len(options) != 4 or any(not o for o in options):
            continue
        correct_answer = resolve_correct_answer(correct_raw, options)
        clean_questions.append(
            {
                "question": question_text,
                "options": options,
                "correct_answer": correct_answer,
                "explanation": explanation,
            }
        )

    if not clean_questions:
        raise UserFacingError("Gemini returned an unexpected response format. Please try again.")

    return {
        "summary": {"paragraph": paragraph, "key_points": key_points},
        "questions": clean_questions,
    }


def call_gemini(material, harder=False):
    if not GEMINI_API_KEY or _genai_model is None:
        raise UserFacingError(
            "GEMINI_API_KEY is not set. Add your Gemini API key to a .env file and restart the server."
        )

    prompt = build_prompt(harder=harder)
    if material["kind"] == "inline":
        contents = [prompt, {"mime_type": material["mime_type"], "data": material["data"]}]
    else:
        contents = [prompt + "\n\n--- MATERIAL START ---\n" + material["text"] + "\n--- MATERIAL END ---"]

    try:
        response = _genai_model.generate_content(
            contents,
            generation_config={"response_mime_type": "application/json"},
            request_options={"timeout": 90},
        )
    except Exception as exc:  # noqa: BLE001 - surface a friendly message, log the real one
        app.logger.exception("Gemini API call failed")
        message = str(exc)
        if "API key not valid" in message or "API_KEY_INVALID" in message:
            raise UserFacingError("Your Gemini API key was rejected. Please check GEMINI_API_KEY in your .env file.")
        if "deadline" in message.lower() or "timeout" in message.lower():
            raise UserFacingError("The request to Gemini timed out. Please try again.")
        raise UserFacingError("Gemini API call failed. Please try again in a moment.")

    try:
        text = response.text
    except Exception:
        raise UserFacingError("Gemini did not return a usable response. Please try again.")

    if not text or not text.strip():
        raise UserFacingError("Gemini did not return a usable response. Please try again.")

    try:
        data = parse_gemini_json(text)
    except (json.JSONDecodeError, ValueError):
        app.logger.error("Failed to parse Gemini JSON response: %s", text[:2000])
        raise UserFacingError("Gemini returned an unexpected response format. Please try again.")

    return validate_and_normalize_payload(data)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/upload", methods=["POST"])
def upload():
    try:
        if "file" not in request.files or not request.files["file"].filename:
            raise UserFacingError("Please choose a file to upload.")

        material = build_material_from_upload(request.files["file"])
        result = call_gemini(material, harder=False)
        material_id = store_material(material)

        return jsonify(
            {
                "material_id": material_id,
                "filename": material["filename"],
                "summary": result["summary"],
                "questions": result["questions"],
            }
        )
    except UserFacingError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception:
        app.logger.exception("Unexpected error during upload")
        return jsonify({"error": "Something went wrong processing that file. Please try again."}), 500


@app.route("/api/regenerate", methods=["POST"])
def regenerate():
    try:
        payload = request.get_json(silent=True) or {}
        material_id = payload.get("material_id")
        material = MATERIALS.get(material_id)
        if not material:
            raise UserFacingError("This material is no longer available. Please upload the file again.")

        result = call_gemini(material, harder=True)
        return jsonify({"questions": result["questions"]})
    except UserFacingError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception:
        app.logger.exception("Unexpected error during regenerate")
        return jsonify({"error": "Something went wrong generating new questions. Please try again."}), 500


@app.errorhandler(413)
def too_large(_exc):
    return jsonify({"error": "That file is larger than the 20MB limit. Please upload a smaller file."}), 413


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5001))
    app.run(host="0.0.0.0", port=port, debug=True)
