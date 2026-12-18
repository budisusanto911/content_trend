import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import type { DoodleScene, DoodleTheme } from "@/services/RetroVideoService";
import type { StickmanPaper, StickmanScene, StickmanTheme } from "@/services/StickmanVideoService";

export type AIProviderUsed = "gemini" | "groq" | "nvidia" | "preset";

const VALID_RETRO_ICONS = new Set([
  "mimbar", "mosque", "kaaba", "tasbih", "hands", "book", "prayer_mat", "lantern",
  "scrolls", "water_drop", "charity_coin", "compass", "crescent", "sun_rise",
  "rain_cloud", "mountain", "tree", "leaf_sprout", "bird_dove", "waves",
  "speech", "stairs", "heart", "clock", "hourglass", "pen_quill", "key",
  "shield", "scale_balance", "door_arch",
]);

const VALID_RETRO_THEMES = new Set<DoodleTheme>([
  "navy_blue", "emerald_sage", "terracotta_warm", "charcoal_gold",
]);

const VALID_STICKMAN_POSES = new Set([
  "overthinking", "rain_sad", "carrying_burden", "working_tired", "walking_alone",
  "eureka_idea", "pointing_solution", "deep_breath", "climbing_up", "stargazing",
  "coffee_chill", "self_hug", "happy_jump", "high_five_cheer",
]);

const VALID_STICKMAN_THEMES = new Set<StickmanTheme>([
  "calm_ink", "warm_healing", "happy_pop", "midnight_chalk",
]);

const VALID_STICKMAN_PAPERS = new Set<StickmanPaper>([
  "notebook_grid", "lined_journal", "dot_journal", "warm_sketchbook",
]);

function isValidKey(key?: string): key is string {
  if (!key) return false;
  const trimmed = key.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("your_") || trimmed.includes("_here")) return false;
  return true;
}

function extractJsonObject(raw: string): any {
  const cleaned = raw
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("Response AI tidak mengandung JSON valid");
  }
  return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
}

async function callJsonWithFallback(
  systemPrompt: string,
  userPrompt: string
): Promise<{ provider: Exclude<AIProviderUsed, "preset">; data: any } | null> {
  const errors: string[] = [];

  // 1. Gemini (jika GEMINI_API_KEY atau AI_API_KEY berawalan AIza)
  const geminiKey =
    process.env.GEMINI_API_KEY ||
    (process.env.AI_API_KEY?.startsWith("AIza") ? process.env.AI_API_KEY : undefined);

  if (isValidKey(geminiKey)) {
    try {
      const genai = new GoogleGenAI({ apiKey: geminiKey });
      const res = await genai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `${systemPrompt}\n\n${userPrompt}`,
        config: {
          responseMimeType: "application/json",
          temperature: 0.9,
        },
      });
      const text = res.text || "";
      if (text) {
        return { provider: "gemini", data: extractJsonObject(text) };
      }
    } catch (err: any) {
      errors.push(`Gemini: ${err?.message || err}`);
      console.warn("[StudioAIScript] Gemini gagal, lanjut fallback:", err?.message || err);
    }
  }

  // 2. Groq (OpenAI-compatible)
  const groqKey = process.env.GROQ_API_KEY;
  if (isValidKey(groqKey)) {
    try {
      const groq = new OpenAI({
        baseURL: "https://api.groq.com/openai/v1",
        apiKey: groqKey,
      });
      const res = await groq.chat.completions.create({
        model: "llama-3.3-70b-versatile",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        response_format: { type: "json_object" },
        temperature: 0.9,
        max_tokens: 900,
      });
      const text = res.choices[0]?.message?.content || "";
      if (text) {
        return { provider: "groq", data: extractJsonObject(text) };
      }
    } catch (err: any) {
      errors.push(`Groq: ${err?.message || err}`);
      console.warn("[StudioAIScript] Groq gagal, lanjut fallback ke NVIDIA NIM:", err?.message || err);
    }
  }

  // 3. NVIDIA NIM (NVIDIA_API_KEY atau AI_API_KEY non-Gemini)
  const nvidiaKey =
    process.env.NVIDIA_API_KEY ||
    (!process.env.AI_API_KEY?.startsWith("AIza") ? process.env.AI_API_KEY : undefined);

  if (isValidKey(nvidiaKey)) {
    const nvidia = new OpenAI({
      baseURL: "https://integrate.api.nvidia.com/v1",
      apiKey: nvidiaKey,
    });
    const nvidiaModels = [
      "meta/llama-3.3-70b-instruct",
      "nvidia/nemotron-3.5-super-vl-120b-a12b",
    ];
    for (const model of nvidiaModels) {
      try {
        const res = await nvidia.chat.completions.create({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature: 0.9,
          max_tokens: 900,
        });
        const text = res.choices[0]?.message?.content || "";
        if (text) {
          return { provider: "nvidia", data: extractJsonObject(text) };
        }
      } catch (err: any) {
        errors.push(`NVIDIA(${model}): ${err?.message || err}`);
        console.warn(`[StudioAIScript] NVIDIA ${model} gagal:`, err?.message || err);
      }
    }
  }

  if (errors.length > 0) {
    console.warn("[StudioAIScript] Semua provider AI gagal, memakai preset fallback:", errors.join(" | "));
  }
  return null;
}

export class StudioAIScriptService {
  /**
   * Generate naskah Retro Story Video (gaya DzikirQu / Hikmah Islami) yang 100% baru setiap hari.
   */
  static async generateRetroDailyScript(params: {
    topicHint?: string;
    usedTitles: string[];
  }): Promise<{
    provider: Exclude<AIProviderUsed, "preset">;
    seriesTag: string;
    title: string;
    speaker: string;
    theme: DoodleTheme;
    scenes: DoodleScene[];
  } | null> {
    const avoidList =
      params.usedTitles.length > 0
        ? `JANGAN mengulang atau membuat judul yang mirip dengan daftar ini:\n- ${params.usedTitles.slice(0, 40).join("\n- ")}`
        : "Buat topik hikmah Islami harian yang menyentuh, tenang, dan relatable.";

    const topicInstruction = params.topicHint
      ? `Fokus topik utama: "${params.topicHint}".`
      : "Pilih 1 topik baru yang segar tentang ketenangan hati, doa, tawakkal, adab harian, rezeki berkah, syukur, sabar, atau ibadah.";

    const systemPrompt =
      "Kamu adalah penulis naskah video pendek 9:16 berbahasa Indonesia bergaya DzikirQu (hangat, menyentuh, singkat, puitis, tanpa menggurui). WAJIB jawab hanya dalam format JSON valid tanpa teks tambahan.";

    const userPrompt = `Buat 1 konsep video multi-scene (tepat 4 slide) untuk hari ini (${new Date().toLocaleDateString("id-ID")}).
${topicInstruction}
${avoidList}

Aturan WAJIB:
- Setiap slide berisi 1-2 kalimat singkat (maksimal 18 kata) yang mudah dibaca dalam 4-6 detik.
- Bungkus 2-4 kata kunci terpenting di setiap slide dengan tanda bintang seperti *kata penting* agar otomatis di-highlight.
- Gunakan HANYA icon dari daftar ini: ${Array.from(VALID_RETRO_ICONS).join(", ")}
- Gunakan HANYA theme dari daftar ini: navy_blue, emerald_sage, terracotta_warm, charcoal_gold

Format JSON wajib:
{
  "seriesTag": "SERI HIKMAH HARIAN",
  "title": "Judul Singkat Maks 6 Kata",
  "speaker": "Catatan Hikmah Harian",
  "theme": "navy_blue",
  "scenes": [
    { "icon": "heart", "text": "Kalimat slide 1 dengan *kata highlight.*" },
    { "icon": "book", "text": "Kalimat slide 2 dengan *kata highlight.*" },
    { "icon": "hands", "text": "Kalimat slide 3 dengan *kata highlight.*" },
    { "icon": "tasbih", "text": "Kalimat slide 4 dengan *kata highlight.*" }
  ]
}`;

    const aiRes = await callJsonWithFallback(systemPrompt, userPrompt);
    if (!aiRes?.data) return null;

    const d = aiRes.data;
    const rawScenes = Array.isArray(d.scenes) ? d.scenes : [];
    const fallbackIcons = ["book", "heart", "hands", "tasbih"];

    const scenes: DoodleScene[] = rawScenes
      .slice(0, 4)
      .map((s: any, idx: number) => ({
        icon: VALID_RETRO_ICONS.has(String(s?.icon || ""))
          ? String(s.icon)
          : fallbackIcons[idx % fallbackIcons.length],
        text: String(s?.text || "").trim(),
      }))
      .filter((s: DoodleScene) => s.text.length > 5);

    if (scenes.length < 3 || !d.title) return null;

    const theme: DoodleTheme = VALID_RETRO_THEMES.has(d.theme) ? d.theme : "navy_blue";

    return {
      provider: aiRes.provider,
      seriesTag: String(d.seriesTag || "SERI HIKMAH HARIAN").trim().slice(0, 40),
      title: String(d.title).trim().slice(0, 80),
      speaker: String(d.speaker || "Catatan Hikmah Harian").trim().slice(0, 60),
      theme,
      scenes,
    };
  }

  /**
   * Generate naskah Stickman Doodle Story (relatable daily life / self-healing / solusi praktis) yang 100% baru setiap hari.
   */
  static async generateStickmanDailyScript(params: {
    usedTitles: string[];
  }): Promise<{
    provider: Exclude<AIProviderUsed, "preset">;
    title: string;
    theme: StickmanTheme;
    paperStyle: StickmanPaper;
    scenes: StickmanScene[];
  } | null> {
    const avoidList =
      params.usedTitles.length > 0
        ? `JANGAN mengulang atau membuat topik yang mirip dengan daftar ini:\n- ${params.usedTitles.slice(0, 40).join("\n- ")}`
        : "Buat cerita relatable kehidupan sehari-hari yang hangat dan menenangkan.";

    const systemPrompt =
      "Kamu adalah kreator konten video pendek 9:16 Stickman/Chibi berbahasa Indonesia yang relatable (seperti catatan harian tentang overthinking, kerja, pertemanan, istirahat, self-love, produktivitas santai, dan syukur). WAJIB jawab hanya dalam format JSON valid tanpa teks tambahan.";

    const userPrompt = `Buat 1 cerita baru (tepat 4 scene) untuk konten Stickman Doodle hari ini (${new Date().toLocaleDateString("id-ID")}).
${avoidList}

Aturan WAJIB:
- Alur 4 scene: Scene 1 (Hook/POV masalah relatable), Scene 2 (Validasi/alasan singkat), Scene 3 (Solusi kecil & praktis), Scene 4 (Penutup hangat/semangat).
- Setiap scene maksimal 18 kata, santai, natural seperti ngobrol dengan teman.
- Bungkus 2-4 kata paling penting dengan tanda bintang *seperti ini* untuk efek stabilo.
- moodLabel singkat (maks 3-4 kata, misal: "POV: Jam 11 Malam", "Reset 2 Menit").
- Gunakan HANYA pose dari daftar ini: ${Array.from(VALID_STICKMAN_POSES).join(", ")}
- Gunakan HANYA theme dari daftar ini: calm_ink, warm_healing, happy_pop, midnight_chalk
- Gunakan HANYA paperStyle dari daftar ini: notebook_grid, lined_journal, dot_journal, warm_sketchbook

Format JSON wajib:
{
  "title": "Judul Singkat Cerita Hari Ini",
  "theme": "calm_ink",
  "paperStyle": "notebook_grid",
  "scenes": [
    { "pose": "overthinking", "moodLabel": "POV: ...", "text": "Teks scene 1 dengan *stabilo.*" },
    { "pose": "walking_alone", "moodLabel": "...", "text": "Teks scene 2 dengan *stabilo.*" },
    { "pose": "eureka_idea", "moodLabel": "Solusi Simpel", "text": "Teks scene 3 dengan *stabilo.*" },
    { "pose": "coffee_chill", "moodLabel": "Pelan-Pelan", "text": "Teks scene 4 dengan *stabilo.*" }
  ]
}`;

    const aiRes = await callJsonWithFallback(systemPrompt, userPrompt);
    if (!aiRes?.data) return null;

    const d = aiRes.data;
    const rawScenes = Array.isArray(d.scenes) ? d.scenes : [];
    const fallbackPoses = ["overthinking", "walking_alone", "eureka_idea", "coffee_chill"];

    const scenes: StickmanScene[] = rawScenes
      .slice(0, 4)
      .map((s: any, idx: number) => ({
        pose: VALID_STICKMAN_POSES.has(String(s?.pose || ""))
          ? String(s.pose)
          : fallbackPoses[idx % fallbackPoses.length],
        moodLabel: String(s?.moodLabel || `Scene ${idx + 1}`).trim().slice(0, 32),
        text: String(s?.text || "").trim(),
      }))
      .filter((s: StickmanScene) => s.text.length > 5);

    if (scenes.length < 3 || !d.title) return null;

    const theme: StickmanTheme = VALID_STICKMAN_THEMES.has(d.theme) ? d.theme : "calm_ink";
    const paperStyle: StickmanPaper = VALID_STICKMAN_PAPERS.has(d.paperStyle)
      ? d.paperStyle
      : "notebook_grid";

    return {
      provider: aiRes.provider,
      title: String(d.title).trim().slice(0, 80),
      theme,
      paperStyle,
      scenes,
    };
  }
}
