const GHOSTED = new Set(["Ghosted", "No response", "No answer"]);
const QUIET = new Set(["Not eligible", "Withdrew", "Role closed", "Parked"]);

export function stageChipClass(stage: string): string {
  switch (stage) {
    case "Applied":
      return "tone-applied";
    case "In progress":
      return "tone-progress";
    case "Offer":
      return "tone-offer";
    case "Closed":
      return "tone-offer";
    case "Discarded":
    case "Lost":
      return "tone-parked";
    default:
      return "tone-lead";
  }
}

export function pillClass(stage: string, step: string | null, closedReason: string | null): string | null {
  if (stage === "In progress" && step) return "tone-progress";
  if (stage === "Offer" && (step === "Offer received" || step === "Accepted")) return "tone-offer";
  if (stage === "Offer" && step === "Declined") return "tone-declined";
  if (stage === "Closed" && step) return "tone-offer";
  if (stage === "Lost") {
    if (closedReason && GHOSTED.has(closedReason)) return "tone-ghosted";
    if (closedReason) return "tone-rejected";
    return "tone-parked";
  }
  if (stage !== "Discarded" && stage !== "Lost") return null;
  if (closedReason === "Rejected") return "tone-rejected";
  if (closedReason && GHOSTED.has(closedReason)) return "tone-ghosted";
  if (closedReason && QUIET.has(closedReason)) return "tone-parked";
  return "tone-parked";
}
