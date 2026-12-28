import type { WarmupStage } from "@/server/warmup/stage";

const COLOR_CLASSES: Record<WarmupStage["color"], string> = {
  zinc: "bg-zinc-800 text-zinc-400",
  amber: "bg-amber-900 text-amber-300",
  green: "bg-green-900 text-green-300",
  red: "bg-red-900 text-red-300",
};

const BAR_COLOR: Record<WarmupStage["color"], string> = {
  zinc: "bg-zinc-600",
  amber: "bg-amber-500",
  green: "bg-green-500",
  red: "bg-red-500",
};

export function WarmupStageBadge({ stage }: { stage: WarmupStage }) {
  const pct = Math.min(100, Math.round((stage.daysElapsed / stage.daysTarget) * 100));
  return (
    <div className="flex flex-col gap-1">
      <span className={`w-fit rounded px-2 py-0.5 text-xs ${COLOR_CLASSES[stage.color]}`}>{stage.label}</span>
      {stage.label !== "Not started" && (
        <div className="flex items-center gap-1.5">
          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-zinc-800">
            <div className={`h-full ${BAR_COLOR[stage.color]}`} style={{ width: `${pct}%` }} />
          </div>
          <span className="text-[10px] text-zinc-500">
            Day {stage.daysElapsed}/{stage.daysTarget}
          </span>
        </div>
      )}
    </div>
  );
}

export function HealthScoreBar({ score }: { score: number }) {
  const color = score >= 80 ? "bg-green-500" : score >= 50 ? "bg-amber-500" : "bg-red-500";
  const text = score >= 80 ? "text-green-300" : score >= 50 ? "text-amber-300" : "text-red-300";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-zinc-800">
        <div className={`h-full ${color}`} style={{ width: `${score}%` }} />
      </div>
      <span className={`text-xs ${text}`}>{score}%</span>
    </div>
  );
}
