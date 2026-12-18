import { NextResponse } from "next/server";
import { studioAutoPilot, type StudioType } from "@/lib/studioAutoPilot";

export const dynamic = "force-dynamic";

function isValidStudio(v: unknown): v is StudioType {
  return v === "retro" || v === "stickman";
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const studioParam = searchParams.get("studio");
    const status = studioAutoPilot.getStatus();

    if (isValidStudio(studioParam)) {
      return NextResponse.json({
        success: true,
        studio: studioParam,
        config: status.config[studioParam],
        running: status.running[studioParam],
        logs: studioAutoPilot.getLogs(studioParam).slice(0, 20),
      });
    }

    return NextResponse.json({
      success: true,
      ...status,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Gagal memuat konfigurasi Studio AutoPilot" },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const { studio, ...patch } = body || {};

    if (!isValidStudio(studio)) {
      return NextResponse.json(
        { success: false, error: "Parameter 'studio' wajib bernilai 'retro' atau 'stickman'" },
        { status: 400 }
      );
    }

    const updated = studioAutoPilot.updateStudioConfig(studio, patch);
    return NextResponse.json({
      success: true,
      studio,
      config: updated,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Gagal menyimpan jadwal Studio AutoPilot" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { studio, skipPublish = false } = body || {};

    if (!isValidStudio(studio)) {
      return NextResponse.json(
        { success: false, error: "Parameter 'studio' wajib bernilai 'retro' atau 'stickman'" },
        { status: 400 }
      );
    }

    const result = await studioAutoPilot.runStudioJob(studio, "manual", { skipPublish });
    const status = studioAutoPilot.getStatus();

    return NextResponse.json({
      ...result,
      config: status.config[studio],
      logs: studioAutoPilot.getLogs(studio).slice(0, 20),
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Gagal menjalankan build & upload otomatis" },
      { status: 500 }
    );
  }
}
