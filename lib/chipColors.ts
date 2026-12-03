/** Tag colours for the place overlay (background, border and text, per chip). */
export interface TagColour {
  bg: string;
  fg: string;
}

const CHIPS: Record<string, TagColour> = {
  Apparition: { bg: "#d9cfe4", fg: "#42314f" },
  Curse: { bg: "#e4c5b3", fg: "#553224" },
  Possession: { bg: "#e4c9d0", fg: "#52283a" },
  Ritual: { bg: "#e4d7b3", fg: "#52431f" },
  "Black Magic": { bg: "#cfc9d6", fg: "#2e2a3c" },
  "Unknown Entity": { bg: "#c5d8d9", fg: "#244547" },
  Vanishing: { bg: "#d5d9c5", fg: "#3a4224" },
  Abandoned: { bg: "#d9d2c5", fg: "#4a4030" },
  Religion: { bg: "#e2d4c0", fg: "#503b22" },
  "On Screen": { bg: "#c8cde4", fg: "#2a3150" },
};

export function chipColour(chip: string): TagColour {
  return CHIPS[chip] ?? { bg: "#d9d2c5", fg: "#2a251e" };
}

const OPEN: Record<string, TagColour> = {
  yes: { bg: "#cad5b9", fg: "#2f4027" },
  limited: { bg: "#e4d9a8", fg: "#4f4416" },
  "exterior-only": { bg: "#d9d2c5", fg: "#4a4030" },
  no: { bg: "#e4c5b3", fg: "#553224" },
};

export function openColour(value: string): TagColour {
  return OPEN[value] ?? OPEN.no;
}