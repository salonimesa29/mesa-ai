# Mesa AI: Study Assistant

A small Flask app that turns your study material into a summary and a 5-question multiple-choice quiz, using Google Gemini.

Upload a PDF, image (JPG/PNG), TXT, DOCX, or PPTX file (max 20 MB). The app returns:

- A one-paragraph summary plus 3–5 key points
- 5 multiple-choice questions with explanations
- A **Harder questions** button that makes a new, tougher set from the same material

## Setup

```bash
python -m venv venv
venv\Scripts\activate          # Windows
# source venv/bin/activate     # macOS / Linux
pip install -r requirements.txt
```

Copy `.env.example` to `.env` and add your Gemini API key (get one at https://aistudio.google.com/app/apikey):

```
GEMINI_API_KEY=your_gemini_api_key_here
```

## Run

```bash
python app.py
```

Then open http://localhost:5001.

## Configuration

| Variable         | Default            | Description                  |
| ---------------- | ------------------ | ---------------------------- |
| `GEMINI_API_KEY` | (required)         | Your Google Gemini API key   |
| `GEMINI_MODEL`   | `gemini-3.6-flash` | The Gemini model to use      |
| `PORT`           | `5001`             | The port the server runs on  |

## API

- `POST /api/upload`: multipart form with a `file` field. Returns `material_id`, `filename`, `summary`, and `questions`.
- `POST /api/regenerate`: JSON `{ "material_id": "..." }`. Returns a new, harder set of `questions`.

Uploaded material is cached in memory (last 20 files), so it is meant for local, single-user use.
