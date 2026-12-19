"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Share2,
  Loader2,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Video,
  ThumbsUp,
  Camera,
  AlertCircle,
} from "lucide-react";

type Platform = "youtube" | "facebook" | "instagram";

interface PublisherProfile {
  id: string;
  name: string;
  youtubeConnected: boolean;
  facebookConnected: boolean;
  instagramConnected: boolean;
  youtubeChannelTitle?: string | null;
  facebookPageName?: string | null;
  igUsername?: string | null;
}

interface PublishResultItem {
  platform: string;
  success: boolean;
  permalink?: string;
  error?: string;
}

export function StudioPublishPanel({
  videoUrl,
  defaultTitle,
  defaultHook = "",
}: {
  videoUrl: string;
  defaultTitle: string;
  defaultHook?: string;
}) {
  const [profiles, setProfiles] = useState<PublisherProfile[]>([]);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [selectedProfileId, setSelectedProfileId] = useState("");
  const [platforms, setPlatforms] = useState<Platform[]>(["youtube", "facebook", "instagram"]);
  const [title, setTitle] = useState(defaultTitle);
  const [publishing, setPublishing] = useState(false);
  const [results, setResults] = useState<PublishResultItem[] | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setTitle(defaultTitle);
  }, [defaultTitle]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/profiles");
        const data = await res.json();
        const list: PublisherProfile[] = Array.isArray(data) ? data : data.profiles || [];
        if (active) {
          setProfiles(list);
          if (list.length > 0) {
            setSelectedProfileId(list[0].id);
          }
        }
      } catch {
        // ignore
      } finally {
        if (active) setLoadingProfiles(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const selectedProfile = profiles.find((p) => p.id === selectedProfileId);

  const togglePlatform = (p: Platform) => {
    setPlatforms((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]
    );
  };

  const handlePublish = async () => {
    if (!selectedProfileId) {
      setErrorMsg("Pilih Publisher Account terlebih dahulu.");
      return;
    }
    if (platforms.length === 0) {
      setErrorMsg("Pilih minimal satu platform tujuan (YouTube, Facebook, atau Instagram).");
      return;
    }
    setPublishing(true);
    setErrorMsg(null);
    setResults(null);
    try {
      const res = await fetch("/api/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: selectedProfileId,
          platforms,
          clipPath: videoUrl.split("?")[0],
          customTitle: title.trim() || defaultTitle,
          hook: defaultHook,
        }),
      });
      const data = await res.json();
      if (Array.isArray(data.results)) {
        setResults(data.results);
      }
      if (!data.success && !data.results?.length) {
        setErrorMsg(data.error || "Gagal mempublish video.");
      }
    } catch (e: any) {
      setErrorMsg(e?.message || "Network error saat publish.");
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-extrabold text-gray-800 flex items-center gap-1.5">
          <Share2 className="w-3.5 h-3.5 text-blue-600" />
          Publish ke YouTube / FB / IG
        </span>
        <Link
          href="/dashboard/clipper/accounts"
          className="text-[10px] font-bold text-blue-600 hover:underline"
        >
          Atur Akun →
        </Link>
      </div>

      {loadingProfiles ? (
        <div className="flex items-center gap-1.5 text-[11px] text-gray-500 py-1">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Memuat akun publisher...
        </div>
      ) : profiles.length === 0 ? (
        <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2 flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <div>
            Belum ada Publisher Account.{" "}
            <Link href="/dashboard/clipper/accounts" className="underline font-bold">
              Hubungkan akun YouTube / FB / IG di sini
            </Link>
            .
          </div>
        </div>
      ) : (
        <>
          <select
            value={selectedProfileId}
            onChange={(e) => setSelectedProfileId(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Judul video untuk upload..."
            className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                {
                  id: "youtube" as Platform,
                  label: "YouTube",
                  connected: !!selectedProfile?.youtubeConnected,
                  icon: Video,
                  activeCls: "border-red-500 bg-red-50 text-red-700",
                },
                {
                  id: "facebook" as Platform,
                  label: "Facebook",
                  connected: !!selectedProfile?.facebookConnected,
                  icon: ThumbsUp,
                  activeCls: "border-blue-500 bg-blue-50 text-blue-700",
                },
                {
                  id: "instagram" as Platform,
                  label: "Instagram",
                  connected: !!selectedProfile?.instagramConnected,
                  icon: Camera,
                  activeCls: "border-pink-500 bg-pink-50 text-pink-700",
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const checked = platforms.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => togglePlatform(item.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg border text-[10px] font-bold transition-all ${
                    checked
                      ? item.activeCls
                      : "border-gray-200 bg-white text-gray-400 hover:text-gray-600"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  <span
                    className={`text-[9px] font-semibold ${
                      item.connected ? "text-emerald-600" : "text-gray-400"
                    }`}
                  >
                    {item.connected ? "Connected" : "Belum OAuth"}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handlePublish}
            disabled={publishing}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all disabled:opacity-60"
          >
            {publishing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Mengupload...
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5" /> Publish Sekarang ({platforms.length})
              </>
            )}
          </button>
        </>
      )}

      {errorMsg && (
        <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
          {errorMsg}
        </div>
      )}

      {results && results.length > 0 && (
        <div className="space-y-1 pt-1">
          {results.map((r, i) => (
            <div
              key={i}
              className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[11px] border ${
                r.success
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-red-50 border-red-200 text-red-700"
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {r.success ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
                )}
                <span className="font-bold uppercase shrink-0">{r.platform}</span>
                {!r.success && <span className="break-words text-[10px]">{r.error}</span>}
              </div>
              {r.success && r.permalink && (
                <a
                  href={r.permalink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 text-[10px] font-bold underline shrink-0"
                >
                  Lihat <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
