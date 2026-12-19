import fs from "fs";
import path from "path";
import { profileStore } from "@/lib/profileStore";
import { PublishService } from "@/services/PublishService";
import { NotificationService } from "@/services/NotificationService";
import {
  RetroVideoService,
  type DoodleTheme,
} from "@/services/RetroVideoService";
import {
  StickmanVideoService,
  type CharacterStyle,
  type StickmanPaper,
  type StickmanTheme,
  type VoiceIntonation,
} from "@/services/StickmanVideoService";
import {
  StudioAIScriptService,
  type AIProviderUsed,
} from "@/services/StudioAIScriptService";
import type { PublishLog } from "@/lib/lastClipStore";

export type StudioType = "retro" | "stickman";
export type StudioPlatform = "youtube" | "facebook" | "instagram";

export interface RetroAutoConfig {
  topics: string[];
  seriesTag: string;
  speaker: string;
  footerBrand: string;
  theme: DoodleTheme | "auto";
  bgStyle: string;
  borderStyle: string;
  voice: string;
}

export interface StickmanAutoConfig {
  categories: string[];
  channelTag: string;
  charStyle: CharacterStyle | "auto";
  theme: StickmanTheme | "auto";
  paperStyle: StickmanPaper;
  intonation: VoiceIntonation;
  useVoice: boolean;
  voice: string;
  useBgm: boolean;
  bgmTrack: string;
  bgmVolume: number;
}

export interface StudioScheduleConfig {
  enabled: boolean;
  profileId: string;
  platforms: StudioPlatform[];
  scheduleTimes: string[]; // HH:mm lokal, misal ["07:00"] atau ["07:00", "18:00"]
  maxVideosPerDay: number;
  retro?: RetroAutoConfig;
  stickman?: StickmanAutoConfig;
  // Runtime tracking
  rotationIndex: number;
  usedTitles: string[];
  lastAiProvider?: AIProviderUsed | null;
  lastRunDate?: string | null;
  lastRunSlots: string[];
  videosBuiltToday: number;
  lastVideoUrl?: string | null;
  lastTitle?: string | null;
  lastStatus: "idle" | "building" | "publishing" | "success" | "error";
  lastError?: string | null;
  lastRunAt?: string | null;
  lastPublishResults?: PublishLog[];
}

export interface StudioAutoPilotConfig {
  retro: StudioScheduleConfig;
  stickman: StudioScheduleConfig;
}

export interface StudioAutoPilotLog {
  id: string;
  studio: StudioType;
  trigger: "scheduled" | "manual";
  timestamp: string;
  status: "info" | "success" | "error";
  title?: string;
  videoUrl?: string;
  publishResults?: PublishLog[];
  message: string;
}

const TICK_MS = 60 * 1000;

const RETRO_THEMES: DoodleTheme[] = [
  "navy_blue",
  "emerald_sage",
  "terracotta_warm",
  "charcoal_gold",
];

const RETRO_DAILY_TOPICS: string[] = [
  "Tempat Berdoa di Hari Jumat",
  "Obat Hati yang Sedang Gelisah",
  "Keajaiban Sepertiga Malam",
  "Keutamaan Istighfar di Pagi Hari",
  "Rahasia Rezeki yang Berkah",
  "Adab Menjaga Lisan Setiap Hari",
  "Sabar Saat Diuji Kesulitan",
  "Keutamaan Sedekah Subuh",
  "Menjaga Hati dari Rasa Iri",
  "Tawakkal Setelah Berikhtiar",
];

const STICKMAN_CATEGORIES: string[] = [
  "gundah_solusi",
  "burnout_reset",
  "bahagia_syukur",
  "malam_overthinking",
  "bandingkan_diri",
  "malas_mulai",
  "people_pleaser",
  "rejeki_seret",
  "kesepian_ramai",
  "pagi_semangat",
  "kecewa_ekspektasi",
  "kemenangan_kecil",
];

const STICKMAN_CHARS: CharacterStyle[] = [
  "chibi",
  "cat_mochi",
  "hoodie_kid",
  "bear_cozy",
  "cloud_spirit",
  "stickman",
];

declare global {
  // eslint-disable-next-line no-var
  var __studioAutoPilotTimer: NodeJS.Timeout | undefined;
  // eslint-disable-next-line no-var
  var __studioAutoPilotRunning: Record<StudioType, boolean> | undefined;
}

function todayStr(d = new Date()): string {
  return d.toLocaleDateString("en-CA"); // YYYY-MM-DD lokal
}

function nowHHmm(d = new Date()): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function defaultConfig(): StudioAutoPilotConfig {
  return {
    retro: {
      enabled: false,
      profileId: "",
      platforms: ["youtube", "facebook", "instagram"],
      scheduleTimes: ["07:00"],
      maxVideosPerDay: 1,
      retro: {
        topics: [],
        seriesTag: "SERI HIKMAH HARIAN",
        speaker: "Catatan Hikmah Harian",
        footerBrand: "@dzikirqu.app",
        theme: "auto",
        bgStyle: "classic_cream",
        borderStyle: "islamic_star",
        voice: "id-ID-ArdiNeural",
      },
      rotationIndex: 0,
      usedTitles: [],
      lastAiProvider: null,
      lastRunDate: null,
      lastRunSlots: [],
      videosBuiltToday: 0,
      lastVideoUrl: null,
      lastTitle: null,
      lastStatus: "idle",
      lastError: null,
      lastRunAt: null,
      lastPublishResults: [],
    },
    stickman: {
      enabled: false,
      profileId: "",
      platforms: ["youtube", "facebook", "instagram"],
      scheduleTimes: ["18:00"],
      maxVideosPerDay: 1,
      stickman: {
        categories: [],
        channelTag: "@catatan.tenang",
        charStyle: "chibi",
        theme: "auto",
        paperStyle: "notebook_grid",
        intonation: "auto",
        useVoice: true,
        voice: "en-US-AndrewMultilingualNeural",
        useBgm: true,
        bgmTrack: "auto",
        bgmVolume: 0.28,
      },
      rotationIndex: 0,
      usedTitles: [],
      lastAiProvider: null,
      lastRunDate: null,
      lastRunSlots: [],
      videosBuiltToday: 0,
      lastVideoUrl: null,
      lastTitle: null,
      lastStatus: "idle",
      lastError: null,
      lastRunAt: null,
      lastPublishResults: [],
    },
  };
}

class StudioAutoPilot {
  private configPath: string;
  private logPath: string;

  constructor() {
    const dataDir = path.join(process.cwd(), "data");
    if (!fs.existsSync(dataDir)) {
      try {
        fs.mkdirSync(dataDir, { recursive: true });
      } catch {}
    }
    this.configPath = path.join(dataDir, "studio_autopilot.json");
    this.logPath = path.join(dataDir, "studio_autopilot_log.json");
  }

  private getRunningMap(): Record<StudioType, boolean> {
    if (!globalThis.__studioAutoPilotRunning) {
      globalThis.__studioAutoPilotRunning = { retro: false, stickman: false };
    }
    return globalThis.__studioAutoPilotRunning;
  }

  getConfig(): StudioAutoPilotConfig {
    const defaults = defaultConfig();
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = JSON.parse(fs.readFileSync(this.configPath, "utf8") || "{}");
        return {
          retro: {
            ...defaults.retro,
            ...(raw.retro || {}),
            retro: { ...defaults.retro.retro!, ...(raw.retro?.retro || {}) },
          },
          stickman: {
            ...defaults.stickman,
            ...(raw.stickman || {}),
            stickman: { ...defaults.stickman.stickman!, ...(raw.stickman?.stickman || {}) },
          },
        };
      }
    } catch (e) {
      console.error("[StudioAutoPilot] Gagal membaca config:", e);
    }
    return defaults;
  }

  private saveConfig(cfg: StudioAutoPilotConfig) {
    try {
      fs.writeFileSync(this.configPath, JSON.stringify(cfg, null, 2), "utf8");
    } catch (e) {
      console.error("[StudioAutoPilot] Gagal menyimpan config:", e);
    }
  }

  updateStudioConfig(
    studio: StudioType,
    patch: Partial<StudioScheduleConfig>
  ): StudioScheduleConfig {
    const cfg = this.getConfig();
    const current = cfg[studio];

    const validPlatforms: StudioPlatform[] = Array.isArray(patch.platforms)
      ? (patch.platforms.filter((p): p is StudioPlatform =>
          p === "youtube" || p === "facebook" || p === "instagram"
        ))
      : current.platforms;

    const validTimes: string[] = Array.isArray(patch.scheduleTimes)
      ? Array.from(
          new Set(
            patch.scheduleTimes
              .map((t) => String(t).trim())
              .filter((t) => /^\d{2}:\d{2}$/.test(t))
          )
        ).sort()
      : current.scheduleTimes;

    cfg[studio] = {
      ...current,
      ...patch,
      platforms: validPlatforms,
      scheduleTimes: validTimes.length > 0 ? validTimes : current.scheduleTimes,
      maxVideosPerDay: Math.max(1, Math.min(10, Number(patch.maxVideosPerDay ?? current.maxVideosPerDay) || 1)),
      retro:
        studio === "retro"
          ? { ...(current.retro || defaultConfig().retro.retro!), ...(patch.retro || {}) }
          : current.retro,
      stickman:
        studio === "stickman"
          ? { ...(current.stickman || defaultConfig().stickman.stickman!), ...(patch.stickman || {}) }
          : current.stickman,
    };

    this.saveConfig(cfg);
    return cfg[studio];
  }

  getLogs(studio?: StudioType): StudioAutoPilotLog[] {
    try {
      if (fs.existsSync(this.logPath)) {
        const logs: StudioAutoPilotLog[] = JSON.parse(fs.readFileSync(this.logPath, "utf8") || "[]");
        return studio ? logs.filter((l) => l.studio === studio) : logs;
      }
    } catch {}
    return [];
  }

  private addLog(entry: Omit<StudioAutoPilotLog, "id" | "timestamp">) {
    const prefix = entry.status === "error" ? "❌" : entry.status === "success" ? "✅" : "ℹ️";
    console.log(`[StudioAutoPilot:${entry.studio}] ${prefix} ${entry.message}`);
    try {
      const full: StudioAutoPilotLog = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        ...entry,
      };
      const logs = [full, ...this.getLogs()].slice(0, 100);
      fs.writeFileSync(this.logPath, JSON.stringify(logs, null, 2), "utf8");
    } catch {}
  }

  getStatus() {
    return {
      config: this.getConfig(),
      running: { ...this.getRunningMap() },
      logs: this.getLogs().slice(0, 30),
    };
  }

  // ───────────────────────── Execution ─────────────────────────

  async runStudioJob(
    studio: StudioType,
    trigger: "scheduled" | "manual" = "manual",
    options?: { skipPublish?: boolean; slotKey?: string }
  ): Promise<{
    success: boolean;
    videoUrl?: string;
    title?: string;
    publishResults?: PublishLog[];
    error?: string;
  }> {
    const runningMap = this.getRunningMap();
    if (runningMap[studio]) {
      return { success: false, error: `Build otomatis ${studio} sedang berjalan.` };
    }

    runningMap[studio] = true;
    const cfg = this.getConfig();
    const sc = cfg[studio];
    const today = todayStr();

    // Reset daily counter jika berganti hari
    if (sc.lastRunDate !== today) {
      sc.lastRunDate = today;
      sc.videosBuiltToday = 0;
      sc.lastRunSlots = [];
    }

    sc.lastStatus = "building";
    sc.lastError = null;
    this.saveConfig(cfg);

    this.addLog({
      studio,
      trigger,
      status: "info",
      message: `Memulai auto-build video ${studio === "retro" ? "Retro Story" : "Stickman Doodle"} (${trigger})...`,
    });

    try {
      let videoUrl = "";
      let title = "";
      let hook = "";
      let aiProviderUsed: AIProviderUsed = "preset";
      const usedTitles = Array.isArray(sc.usedTitles) ? sc.usedTitles : [];

      if (studio === "retro") {
        const rc = sc.retro || defaultConfig().retro.retro!;
        const customTopics = rc.topics && rc.topics.length > 0 ? rc.topics : [];
        const topicHint =
          customTopics.length > 0
            ? customTopics[sc.rotationIndex % customTopics.length]
            : undefined;

        // 1. Coba generate naskah 100% baru via AI (Gemini -> Groq -> NVIDIA NIM)
        const aiConcept = await StudioAIScriptService.generateRetroDailyScript({
          topicHint,
          usedTitles,
        });

        let concept: {
          seriesTag: string;
          title: string;
          speaker: string;
          theme: DoodleTheme;
          scenes: { icon: string; text: string }[];
        };

        if (aiConcept) {
          aiProviderUsed = aiConcept.provider;
          concept = aiConcept;
        } else {
          const topicPool = customTopics.length > 0 ? customTopics : RETRO_DAILY_TOPICS;
          const chosenTopic = topicPool[sc.rotationIndex % topicPool.length];
          concept = await RetroVideoService.generateScriptConcept(chosenTopic);
        }

        const chosenTheme: DoodleTheme =
          rc.theme === "auto"
            ? concept.theme || RETRO_THEMES[sc.rotationIndex % RETRO_THEMES.length]
            : rc.theme;

        title = concept.title;
        hook = (concept.scenes?.[0]?.text || "").replace(/\*/g, "");

        const renderRes = await RetroVideoService.renderVideo({
          seriesTag: rc.seriesTag || concept.seriesTag,
          title,
          speaker: rc.speaker || concept.speaker,
          footerBrand: rc.footerBrand || "",
          theme: chosenTheme,
          bgStyle: rc.bgStyle || "classic_cream",
          borderStyle: rc.borderStyle || "islamic_star",
          voice: rc.voice || "id-ID-ArdiNeural",
          scenes: concept.scenes,
        });

        if (!renderRes.success || !renderRes.videoUrl) {
          console.error("[StudioAutoPilot] Retro render failed:", renderRes.error, renderRes.logs);
          throw new Error(renderRes.error || "Gagal merender video Retro Story");
        }
        videoUrl = renderRes.videoUrl;
      } else {
        const stc = sc.stickman || defaultConfig().stickman.stickman!;

        // 1. Coba generate cerita 100% baru via AI (Gemini -> Groq -> NVIDIA NIM)
        const aiStory = await StudioAIScriptService.generateStickmanDailyScript({
          usedTitles,
        });

        let chosenTheme: StickmanTheme;
        let chosenPaper: StickmanPaper;
        let scenesToRender;

        if (aiStory) {
          aiProviderUsed = aiStory.provider;
          chosenTheme = stc.theme === "auto" ? aiStory.theme : stc.theme;
          chosenPaper = stc.paperStyle || aiStory.paperStyle;
          scenesToRender = aiStory.scenes;
          title = aiStory.title;
          hook = (aiStory.scenes?.[0]?.text || "").replace(/\*/g, "");
        } else {
          const catPool =
            stc.categories && stc.categories.length > 0
              ? stc.categories
              : STICKMAN_CATEGORIES;
          const chosenCategory = catPool[sc.rotationIndex % catPool.length];
          const preset = StickmanVideoService.getStoryPreset(chosenCategory);

          chosenTheme = stc.theme === "auto" ? preset.theme : stc.theme;
          chosenPaper = stc.paperStyle || preset.paperStyle;
          scenesToRender = preset.scenes;
          title = preset.scenes?.[0]?.moodLabel
            ? `${preset.scenes[0].moodLabel} — ${(preset.scenes[0].text || "").replace(/\*/g, "").slice(0, 60)}`
            : `Catatan Harian #${sc.rotationIndex + 1}`;
          hook = (preset.scenes?.[0]?.text || "").replace(/\*/g, "");
        }

        const chosenChar: CharacterStyle =
          stc.charStyle === "auto"
            ? STICKMAN_CHARS[sc.rotationIndex % STICKMAN_CHARS.length]
            : stc.charStyle;

        const renderRes = await StickmanVideoService.renderVideo({
          theme: chosenTheme,
          paperStyle: chosenPaper,
          charStyle: chosenChar,
          intonation: stc.intonation || "auto",
          channelTag: stc.channelTag || "@catatan.tenang",
          useVoice: stc.useVoice ?? true,
          voice: stc.voice || "en-US-AndrewMultilingualNeural",
          useBgm: stc.useBgm ?? true,
          bgmTrack: stc.bgmTrack || "auto",
          bgmVolume: stc.bgmVolume ?? 0.28,
          scenes: scenesToRender,
        });

        if (!renderRes.success || !renderRes.videoUrl) {
          console.error("[StudioAutoPilot] Stickman render failed:", renderRes.error, renderRes.logs);
          throw new Error(renderRes.error || "Gagal merender video Stickman Doodle");
        }
        videoUrl = renderRes.videoUrl;
      }

      // Update state: video berhasil di-build + simpan judul ke riwayat anti-duplikat
      const latestCfg = this.getConfig();
      const target = latestCfg[studio];
      target.rotationIndex = (target.rotationIndex || 0) + 1;
      target.lastAiProvider = aiProviderUsed;
      target.usedTitles = Array.from(new Set([title, ...(target.usedTitles || [])])).slice(0, 60);
      target.lastVideoUrl = videoUrl;
      target.lastTitle = title;
      target.lastRunAt = new Date().toISOString();
      target.lastRunDate = today;
      target.videosBuiltToday = (target.videosBuiltToday || 0) + 1;
      if (options?.slotKey && !target.lastRunSlots.includes(options.slotKey)) {
        target.lastRunSlots.push(options.slotKey);
      }

      let publishResults: PublishLog[] = [];

      if (!options?.skipPublish && target.platforms.length > 0 && target.profileId) {
        target.lastStatus = "publishing";
        this.saveConfig(latestCfg);

        const profiles = await profileStore.getProfiles();
        const profile = profiles.find((p) => p.id === target.profileId);

        if (!profile) {
          const errMsg = "Video berhasil di-build, tetapi Publisher Account tidak ditemukan.";
          target.lastStatus = "error";
          target.lastError = errMsg;
          this.saveConfig(latestCfg);
          this.addLog({
            studio,
            trigger,
            status: "error",
            title,
            videoUrl,
            message: errMsg,
          });
          return { success: false, videoUrl, title, error: errMsg };
        }

        publishResults = await PublishService.publishClip({
          profile,
          platforms: target.platforms,
          clipPath: videoUrl,
          title,
          hook,
        });

        const successCount = publishResults.filter((r) => r.success).length;
        const failedSummary = publishResults
          .filter((r) => !r.success)
          .map((r) => `${r.platform}: ${r.error}`)
          .join(" | ");

        target.lastPublishResults = publishResults;
        target.lastStatus = successCount > 0 ? "success" : "error";
        target.lastError = failedSummary || null;
        this.saveConfig(latestCfg);

        // Kirim notifikasi webhook jika diaktifkan
        try {
          const validPermalinks = publishResults
            .filter((r) => r.success && r.permalink)
            .map((r) => ({ platform: r.platform, url: r.permalink }));

          await NotificationService.sendNotification({
            title,
            hook,
            videoPath: videoUrl,
            sourceUrl: "",
            permalinks: validPermalinks,
            status: successCount > 0 ? "published" : "error",
          });
        } catch {}

        this.addLog({
          studio,
          trigger,
          status: successCount > 0 ? "success" : "error",
          title,
          videoUrl,
          publishResults,
          message:
            successCount > 0
              ? `[AI: ${aiProviderUsed.toUpperCase()}] Build & upload selesai (${successCount}/${publishResults.length} platform sukses): "${title}"`
              : `[AI: ${aiProviderUsed.toUpperCase()}] Video selesai di-build, namun upload gagal: ${failedSummary}`,
        });

        return {
          success: successCount > 0,
          videoUrl,
          title,
          publishResults,
          error: successCount > 0 ? undefined : failedSummary,
        };
      } else {
        target.lastStatus = "success";
        target.lastError = null;
        target.lastPublishResults = [];
        this.saveConfig(latestCfg);

        this.addLog({
          studio,
          trigger,
          status: "success",
          title,
          videoUrl,
          message: `[AI: ${aiProviderUsed.toUpperCase()}] Build video selesai (tanpa auto-publish): "${title}" -> ${videoUrl}`,
        });

        return { success: true, videoUrl, title, publishResults: [] };
      }
    } catch (err: any) {
      const msg = err?.message || "Gagal menjalankan auto-build studio";
      const errCfg = this.getConfig();
      errCfg[studio].lastStatus = "error";
      errCfg[studio].lastError = msg;
      errCfg[studio].lastRunAt = new Date().toISOString();
      this.saveConfig(errCfg);

      this.addLog({
        studio,
        trigger,
        status: "error",
        message: msg,
      });

      return { success: false, error: msg };
    } finally {
      runningMap[studio] = false;
    }
  }

  // ───────────────────────── Scheduler Tick ─────────────────────────

  async runTick(): Promise<{ ran: StudioType[] }> {
    const cfg = this.getConfig();
    const today = todayStr();
    const nowTime = nowHHmm();
    const ran: StudioType[] = [];

    for (const studio of ["retro", "stickman"] as StudioType[]) {
      const sc = cfg[studio];
      if (!sc.enabled) continue;
      if (this.getRunningMap()[studio]) continue;

      const builtToday = sc.lastRunDate === today ? sc.videosBuiltToday || 0 : 0;
      if (builtToday >= (sc.maxVideosPerDay || 1)) continue;

      const slotsDoneToday = sc.lastRunDate === today ? sc.lastRunSlots || [] : [];
      const dueSlot = (sc.scheduleTimes || []).find((t) => {
        const slotKey = `${today}@${t}`;
        return t <= nowTime && !slotsDoneToday.includes(slotKey);
      });

      if (dueSlot) {
        const slotKey = `${today}@${dueSlot}`;
        ran.push(studio);
        await this.runStudioJob(studio, "scheduled", { slotKey });
      }
    }

    return { ran };
  }

  ensureStarted() {
    if (globalThis.__studioAutoPilotTimer) return;
    console.log("[StudioAutoPilot] ⏰ Mengaktifkan Daily Studio Auto-Build & Auto-Upload scheduler (cek tiap 1 menit)");
    globalThis.__studioAutoPilotTimer = setInterval(() => {
      this.runTick().catch((err) => {
        console.error("[StudioAutoPilot] Tick error:", err);
      });
    }, TICK_MS);
  }
}

export const studioAutoPilot = new StudioAutoPilot();
