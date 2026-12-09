export const ELF_MESSAGES = {
  enrich: [
    "The elves are reading their About page so you don't have to",
    "Counting employees. One elf lost count at 47",
    "Asking LinkedIn politely. Very politely",
    "Following the money: funding rounds incoming",
    "An elf found the careers page. Celebrations ensue",
    "Checking if 'remote-friendly' really means remote",
  ],
  roles: [
    "Elves are scanning the job board",
    "Filtering out Product Marketing. Nice try",
    "Looking for 'Product Manager' in 14 creative spellings",
  ],
  gmail: [
    "Elves are sorting your inbox (they skipped the newsletters)",
    "Spotted a recruiter. Taking notes",
    "Not sending anything. Elves only write drafts",
  ],
  match: [
    "Comparing your CV with the role",
    "Looking for overlap, not wishes",
    "Writing three reasons, and what is missing",
  ],
  draft: [
    "Polishing your best bullets",
    "No invented achievements. Elf's honor",
    "Removing the word 'synergy'",
    "Making it sound like you, only more caffeinated",
  ],
} as const;

export type ElfTask = keyof typeof ELF_MESSAGES;

export function pickElfLine(lines: readonly string[], previous: string | null, roll: number): string {
  if (!lines.length) return "";
  const index = Math.min(lines.length - 1, Math.max(0, Math.floor(roll * lines.length)));
  const picked = lines[index] ?? lines[0] ?? "";
  if (picked !== previous || lines.length === 1) return picked;
  return lines[(index + 1) % lines.length] ?? picked;
}

export function nextElfLine(task: ElfTask, previous: string | null): string {
  return pickElfLine(ELF_MESSAGES[task], previous, Math.random());
}
