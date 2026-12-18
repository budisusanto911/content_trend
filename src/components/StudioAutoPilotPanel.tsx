"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bot,
  Clock,
  Play,
  Save,
  Plus,
  X,
  Loader2,
  CheckCircle2,
  XCircle,
  Video,
  ThumbsUp,
  Camera,
  ExternalLink,
  RefreshCw,
} from "lucide-react";

type StudioType = "retro" | "stickman";
type Platform = "youtube" | "facebook" | "instagram";

interface PublisherProfile {
  id: string;
  name: string;
  youtubeConnected: boolean;
  facebookConnected: boolean;
  instagramConnected: boolean;
}

interface PublishLog {
  platform: string;
  success: boolean;
  permalink?: string;
  error?: string;
}

interface StudioScheduleConfig {
  enabled: boolean;
  profileId: string;
  platforms: Platform[];
  scheduleTimes: string[];
  maxVideosPerDay: number;
  retro?: {
    topics: string[];
    [key: string]: any;
  };
  stickman?: {
    categories: string[];
    [key: string]: any;
  };
  lastVideoUrl?: string | null;
  lastTitle?: string | null;
  lastStatus: "idle" | "building" | "publishing" | "success" | "error";
  lastError?: string | null;
  lastRunAt?: string | null;
  lastPublishResults?: PublishLog[];
  videosBuiltToday?: number;
}

interface StudioLogEntry {
  id: string;
  timestamp: string;
  trigger: "scheduled" | "manual";
  status: "info" | "success" | "error";
  title?: string;
  videoUrl?: string;
  publishResults?: PublishLog[];
  message: string;
}

export function StudioAutoPilotPanel({
  studio,
  currentStudioOptions,
}: {
  studio: StudioType;
  currentStudioOptions: Record<string, any>;
}) {
  const [profiles, setProfiles] = useState<PublisherProfile[]>([]);
  const [config, setConfig] = useState<StudioScheduleConfig | null>(null);
  const [logs, setLogs] = useState<StudioLogEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [newTime, setNewTime] = useState("08:00");
  const [topicsText, setTopicsText] = useState("");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [cfgRes, profRes] = await Promise.all([
        fetch(`/api/studio-autopilot?studio=${studio}`),
        fetch("/api/profiles"),
      ]);
      const cfgData = await cfgRes.json();
      const profData = await profRes.json();

      const profList: PublisherProfile[] = Array.isArray(profData)
        ? profData
        : profData.profiles || [];
      setProfiles(profList);

      if (cfgData.success && cfgData.config) {
        const c: StudioScheduleConfig = cfgData.config;
        if (!c.profileId && profList.length > 0) {
          c.profileId = profList[0].id;
        }
        setConfig(c);
        setRunning(!!cfgData.running);
        setLogs(Array.isArray(cfgData.logs) ? cfgData.logs : []);
        if (studio === "retro" && Array.isArray(c.retro?.topics)) {
          setTopicsText(c.retro!.topics.join("\n"));
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [studio]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const togglePlatform = (p: Platform) => {
    if (!config) return;
    const exists = config.platforms.includes(p);
    setConfig({
      ...config,
      platforms: exists
        ? config.platforms.filter((item) => item !== p)
        : [...config.platforms, p],
    });
  };

  const addScheduleTime = () => {
    if (!config || !/^\d{2}:\d{2}$/.test(newTime)) return;
    if (config.scheduleTimes.includes(newTime)) return;
    setConfig({
      ...config,
      scheduleTimes: [...config.scheduleTimes, newTime].sort(),
    });
  };

  const removeScheduleTime = (t: string) => {
    if (!config || config.scheduleTimes.length <= 1) return;
    setConfig({
      ...config,
      scheduleTimes: config.scheduleTimes.filter((item) => item !== t),
    });
  };

  const handleSave = async (overrideEnabled?: boolean) => {
    if (!config) return;
    setSaving(true);
    setNotice(null);
    try {
      const payload: Record<string, any> = {
        studio,
        enabled: overrideEnabled ?? config.enabled,
        profileId: config.profileId,
        platforms: config.platforms,
        scheduleTimes: config.scheduleTimes,
        maxVideosPerDay: config.maxVideosPerDay,
      };

      if (studio === "retro") {
        const parsedTopics = topicsText
          .split(/\n|,/)
          .map((s) => s.trim())
          .filter(Boolean);
        payload.retro = {
          ...currentStudioOptions,
          topics: parsedTopics,
        };
      } else {
        payload.stickman = {
          ...currentStudioOptions,
        };
      }

      const res = await fetch("/api/studio-autopilot", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success && data.config) {
        setConfig(data.config);
        setNotice({
          type: "ok",
          text: data.config.enabled
            ? `Jadwal harian AKTIF (${data.config.scheduleTimes.join(", ")}) -> ${data.config.platforms.join(", ").toUpperCase()}`
            : "Jadwal harian disimpan (status nonaktif).",
        });
      } else {
        setNotice({ type: "err", text: data.error || "Gagal menyimpan jadwal." });
      }
    } catch (e: any) {
      setNotice({ type: "err", text: e?.message || "Gagal menyimpan jadwal." });
    } finally {
      setSaving(false);
    }
  };

  const handleRunNow = async () => {
    if (!config) return;
    setTriggering(true);
    setNotice(null);
    try {
      // Simpan config terbaru dulu sebelum run
      await handleSave();
      const res = await fetch("/api/studio-autopilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studio }),
      });
      const data = await res.json();
      if (data.config) setConfig(data.config);
      if (Array.isArray(data.logs)) setLogs(data.logs);
      if (data.success) {
        setNotice({
          type: "ok",
          text: `Berhasil build & upload: "${data.title || "Video baru"}"`,
        });
      } else {
        setNotice({
          type: "err",
          text: data.error || "Build/upload selesai dengan error. Cek log di bawah.",
        });
      }
    } catch (e: any) {
      setNotice({ type: "err", text: e?.message || "Gagal menjalankan job." });
    } finally {
      setTriggering(false);
    }
  };

  if (loading || !config) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center gap-2 text-xs text-gray-500">
        <Loader2 className="w-4 h-4 animate-spin" /> Memuat jadwal Auto-Build & Auto-Upload Harian...
      </div>
    );
  }

  const selectedProfile = profiles.find((p) => p.id === config.profileId);

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              config.enabled ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-500"
            }`}
          >
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-black text-gray-900 flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span>Auto-Build &amp; Auto-Upload Harian</span>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                  config.enabled
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-gray-100 text-gray-500"
                }`}
              >
                {config.enabled ? "AKTIF" : "NONAKTIF"}
              </span>
            </h2>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Render video baru tiap hari secara otomatis lalu upload ke YouTube Shorts, Facebook Reels &amp; Instagram Reels.
            </p>
          </div>
        </div>

        <label className="inline-flex items-center justify-between sm:justify-start gap-2 cursor-pointer select-none px-3 py-2 sm:p-0 rounded-xl bg-gray-50 sm:bg-transparent border border-gray-100 sm:border-0 shrink-0">
          <span className="text-xs font-bold text-gray-700">
            {config.enabled ? "Jadwal Hidup" : "Jadwal Mati"}
          </span>
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => {
              const next = e.target.checked;
              setConfig({ ...config, enabled: next });
              handleSave(next);
            }}
            className="w-4 h-4 accent-emerald-600 cursor-pointer"
          />
        </label>
      </div>

      {/* Config Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
        {/* 1. Publisher Account */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wide">
              1. Publisher Account
            </label>
            <Link
              href="/dashboard/clipper/accounts"
              className="text-[10px] font-bold text-blue-600 hover:underline"
            >
              Kelola Akun →
            </Link>
          </div>
          {profiles.length === 0 ? (
            <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
              Belum ada akun. Buat dulu di{" "}
              <Link href="/dashboard/clipper/accounts" className="underline font-bold">
                Publisher Accounts
              </Link>
              .
            </div>
          ) : (
            <select
              value={config.profileId}
              onChange={(e) => setConfig({ ...config, profileId: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-800"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          {selectedProfile && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  selectedProfile.youtubeConnected
                    ? "bg-red-50 text-red-700"
                    : "bg-gray-100 text-gray-400"
                }`}
              >
                YT: {selectedProfile.youtubeConnected ? "OK" : "Off"}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  selectedProfile.facebookConnected
                    ? "bg-blue-50 text-blue-700"
                    : "bg-gray-100 text-gray-400"
                }`}
              >
                FB: {selectedProfile.facebookConnected ? "OK" : "Off"}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  selectedProfile.instagramConnected
                    ? "bg-pink-50 text-pink-700"
                    : "bg-gray-100 text-gray-400"
                }`}
              >
                IG: {selectedProfile.instagramConnected ? "OK" : "Off"}
              </span>
            </div>
          )}
        </div>

        {/* 2. Target Platforms */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wide block">
            2. Platform Auto-Upload
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                {
                  id: "youtube" as Platform,
                  label: "YouTube",
                  icon: Video,
                  active: "border-red-500 bg-red-50 text-red-700",
                },
                {
                  id: "facebook" as Platform,
                  label: "Facebook",
                  icon: ThumbsUp,
                  active: "border-blue-500 bg-blue-50 text-blue-700",
                },
                {
                  id: "instagram" as Platform,
                  label: "Instagram",
                  icon: Camera,
                  active: "border-pink-500 bg-pink-50 text-pink-700",
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const selected = config.platforms.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => togglePlatform(item.id)}
                  className={`flex flex-col items-center justify-center gap-1 py-2 rounded-xl border text-[11px] font-bold transition-all ${
                    selected
                      ? item.active
                      : "border-gray-200 bg-gray-50 text-gray-400 hover:text-gray-600"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Schedule Times */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wide flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> 3. Jam Build &amp; Upload Harian
          </label>
          <div className="flex flex-wrap gap-1.5">
            {config.scheduleTimes.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-900 text-white text-xs font-bold"
              >
                {t}
                {config.scheduleTimes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeScheduleTime(t)}
                    className="text-gray-400 hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="time"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="px-2 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold"
            />
            <button
              type="button"
              onClick={addScheduleTime}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold"
            >
              <Plus className="w-3 h-3" /> Tambah Jam
            </button>
            <div className="inline-flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={10}
                value={config.maxVideosPerDay}
                onChange={(e) =>
                  setConfig({ ...config, maxVideosPerDay: Math.max(1, Number(e.target.value) || 1) })
                }
                title="Maks video per hari"
                className="w-14 px-2 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-center"
              />
              <span className="text-[10px] text-gray-400 font-semibold">/hari</span>
            </div>
          </div>
        </div>
      </div>

      {/* Optional Retro Topics Queue */}
      {studio === "retro" && (
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wide block">
            Antrian Topik Harian (Opsional — 1 topik per baris, kosong = rotasi 10 topik bawaan)
          </label>
          <textarea
            rows={2}
            value={topicsText}
            onChange={(e) => setTopicsText(e.target.value)}
            placeholder="Contoh:&#10;Keutamaan Sedekah Subuh&#10;Obat Hati yang Gelisah"
            className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-gray-100">
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => handleSave()}
            disabled={saving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-gray-900 hover:bg-black text-white text-xs font-bold transition-all disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Simpan Jadwal &amp; Style
          </button>

          <button
            type="button"
            onClick={handleRunNow}
            disabled={triggering || running}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all disabled:opacity-60"
          >
            {triggering || running ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Sedang Build &amp; Upload...
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" /> Tes Build &amp; Upload Sekarang
              </>
            )}
          </button>

          <button
            type="button"
            onClick={loadData}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-xs font-bold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        <div className="text-[11px] text-gray-500 font-medium text-center sm:text-right">
          Hari ini: <strong className="text-gray-800">{config.videosBuiltToday || 0}</strong> /{" "}
          {config.maxVideosPerDay} video
        </div>
      </div>

      {notice && (
        <div
          className={`text-xs font-semibold px-3 py-2 rounded-xl border ${
            notice.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Recent Logs */}
      {logs.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider">
            Riwayat Auto-Build &amp; Upload Terakhir
          </p>
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {logs.slice(0, 5).map((log) => (
              <div
                key={log.id}
                className="flex items-start justify-between gap-2 px-3 py-2 rounded-xl bg-gray-50 border border-gray-100 text-[11px]"
              >
                <div className="flex items-start gap-2 min-w-0">
                  {log.status === "success" ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : log.status === "error" ? (
                    <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-800 break-words">{log.message}</p>
                    <p className="text-[10px] text-gray-400">
                      {new Date(log.timestamp).toLocaleString("id-ID")} • {log.trigger}
                    </p>
                  </div>
                </div>
                {log.videoUrl && (
                  <a
                    href={log.videoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-blue-600 hover:underline shrink-0"
                  >
                    MP4 <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
