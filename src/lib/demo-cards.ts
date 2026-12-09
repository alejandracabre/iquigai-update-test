export type DemoCard = {
  pipeline: "job" | "fractional";
  stage: string;
  name: string;
  company: string;
  role: string;
  notes: string;
};

export const DEMO_CARDS: DemoCard[] = [
  { pipeline: "job", stage: "Lead", name: "Jordan Hale", company: "Northwind Analytics", role: "Product manager", notes: "Demo card. Fictional company." },
  { pipeline: "job", stage: "Applied", name: "Riley Cho", company: "Brightpath Studio", role: "Program manager", notes: "Demo card. Fictional company." },
  { pipeline: "job", stage: "In progress", name: "Sam Okonkwo", company: "Harborlane", role: "Operations lead", notes: "Demo card. Fictional company." },
  { pipeline: "job", stage: "Offer", name: "Quinn Adler", company: "Paperkite Labs", role: "Project manager", notes: "Demo card. Fictional company." },
  { pipeline: "job", stage: "Discarded", name: "Alex Marin", company: "Copperline", role: "Delivery manager", notes: "Demo card. Fictional company." },
  { pipeline: "fractional", stage: "Lead", name: "Remy Ellison", company: "Lumen Field", role: "Fractional lead", notes: "Demo card. Fictional company." },
  { pipeline: "fractional", stage: "Contacted", name: "Casey Nguyen", company: "Kindred Workshop", role: "Advisor", notes: "Demo card. Fictional company." },
  { pipeline: "fractional", stage: "In progress", name: "Taylor Brooks", company: "Moss and Birch", role: "Consulting lead", notes: "Demo card. Fictional company." },
  { pipeline: "fractional", stage: "Closed", name: "Jamie Patel", company: "Waystation Co", role: "Interim lead", notes: "Demo card. Fictional company." },
  { pipeline: "fractional", stage: "Lost", name: "Robin Hale", company: "Fieldnote Studio", role: "Consulting partner", notes: "Demo card. Fictional company." },
];

export function demoKey(card: Pick<DemoCard, "pipeline" | "company">): string {
  return `${card.pipeline}:${card.company}`;
}
