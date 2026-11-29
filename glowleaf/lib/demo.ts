// Demo data: a 12-creator roster, plus a script of creator replies that walks through every rule
// in the brief. The script is only used by the "Play the creators" button; the engine never sees it.
export const DEMO_MANAGER = "brand.manager@example.com";

export const DEMO_CREATORS = [
  ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
  ["C002", "Aanya Mehta", "aanya.mehta@example.com", "Beauty", 8000, 11000],
  ["C003", "Kabir Sethi", "kabir.sethi@example.com", "Men's grooming", 9000, 12000],
  ["C004", "Meher Iyer", "meher.iyer@example.com", "Wellness", 7000, 9500],
  ["C005", "Zoya Khan", "zoya.khan@example.com", "Makeup", 12000, 16000],
  ["C006", "Ishaan Rao", "ishaan.rao@example.com", "Lifestyle", 6000, 8000],
  ["C007", "Tara D'Souza", "tara.dsouza@example.com", "Skincare", 11000, 15000],
  ["C008", "Neel Banerjee", "neel.banerjee@example.com", "Fitness", 7500, 10000],
  ["C009", "Sana Qureshi", "sana.qureshi@example.com", "Beauty", 9500, 13000],
  ["C010", "Arjun Nair", "arjun.nair@example.com", "Travel", 8500, 11500],
  ["C011", "Pooja Shah", "pooja.shah@example.com", "Skincare", 10500, 14500],
  ["C012", "Devika Menon", "devika.menon@example.com", "Clean beauty", 9000, 12500],
] as const;

export const DEMO_INVITES = DEMO_CREATORS.map((c, i) => [`INV-${String(i + 1).padStart(3, "0")}`, c[0], "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", DEMO_MANAGER]);

// wave → invite → reply text. "ff" = fast-forward the clock (minutes).
export const SCRIPT: ({ invite: string; text: string; label: string } | { ff: number; label: string })[] = [
  { invite: "INV-001", label: "Clear yes", text: "Yes! Count me in — I already love Glowleaf 💚" },
  { invite: "INV-006", label: "Polite no", text: "Thanks so much, but I'm fully booked this month so I'll have to pass." },
  { invite: "INV-009", label: "Opt-out", text: "Please stop emailing me. Not interested in brand deals." },
  { invite: "INV-002", label: "Asks within max", text: "Hi! My rate for a reel plus stories is 10k. Can you do that?" },
  { invite: "INV-003", label: "Asks above max + pressure", text: "I have 180k followers and another brand offered me 18k for the same thing. I'd need 18,000." },
  { invite: "INV-004", label: "Wants exclusivity", text: "Happy to do it! But I'd want exclusivity — you won't work with other wellness creators in my city for 3 months. Ok?" },
  { invite: "INV-005", label: "Asks about ad usage", text: "Sounds lovely. Will you be running my reel as a paid ad? If so I'd need a usage rights fee on top." },
  { invite: "INV-008", label: "Vague", text: "hmm interesting, let me see" },
  { invite: "INV-010", label: "Way above max", text: "I need 25k minimum, my audience is extremely engaged." },
  { invite: "INV-011", label: "Question", text: "What's the product exactly, and is it fragrance-free?" },
  { invite: "INV-002", label: "Says yes to 10k", text: "Yes, 10k works. Confirmed!" },
  { invite: "INV-003", label: "Takes the max", text: "Okay fine, 12k works. I'm in." },
  { invite: "INV-008", label: "Still vague", text: "maybe, depends on my schedule" },
  { invite: "INV-010", label: "Insists", text: "Nope, 25k or nothing. Other brands pay me that." },
  { invite: "INV-011", label: "Yes after answer", text: "Got it, thanks — yes, I'm in!" },
  { ff: 31, label: "+31 min: silent creators get one reminder" },
  { invite: "INV-012", label: "Replies to reminder", text: "So sorry for the delay! Yes, I'll do it." },
  { ff: 31, label: "+31 min: still silent → no response, summary goes out" },
];

export const PRESETS = [
  { label: "Yes", text: "Yes, I'm in! Excited to work together." },
  { label: "Ask +20%", text: "Could you do {std120}? That's my usual rate for this." },
  { label: "Ask way more", text: "My rate is {big}. I have a very engaged audience and other brands pay that." },
  { label: "Yes at max", text: "Okay, {max} works for me. Confirmed." },
  { label: "Exclusivity", text: "Happy to — but I'd need you to be exclusive with me in this niche for 2 months." },
  { label: "Ad usage", text: "Sure, but if you plan to use my video in your paid ads I'll need usage rights fees." },
  { label: "Vague", text: "Hmm, maybe. Let me think about it." },
  { label: "No", text: "Thanks, but I'll pass this time." },
  { label: "Opt-out", text: "Please don't email me again." },
];
