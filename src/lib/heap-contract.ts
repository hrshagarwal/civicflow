import { z } from "zod";

export const centres = {
  kanpur: [26.452, 80.3068],
  saharanpur: [29.966, 77.548],
} as const;
export function distance(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
) {
  const east = (a.lng - b.lng) * Math.cos(((a.lat + b.lat) * Math.PI) / 360);
  return 111320 * Math.hypot(a.lat - b.lat, east);
}
export const city = z.enum(["kanpur", "saharanpur"]);
const editable = {
  size: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  days: z.int().min(0).max(36500),
  water: z.boolean(),
};
export const report = z
  .strictObject({
    clientId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
    city,
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    ...editable,
  })
  .refine((h) => {
    const [lat, lng] = centres[h.city];
    return distance(h, { lat, lng }) <= 1700; // reaches the corners of the 1200 m map square
  });
const proof = z.enum(["photo-clear", "photo-still-visible", "no-photo"]);
export const patch = z
  .strictObject({ ...editable, clear: z.literal(true), proof })
  .partial()
  .refine((p) =>
    p.clear
      ? !!p.proof
      : !!p.proof ||
        p.size !== undefined ||
        p.days !== undefined ||
        p.water !== undefined,
  );
export type City = z.infer<typeof city>;
export type ReportInput = z.infer<typeof report>;
export type HeapPatch = Partial<Pick<ReportInput, "water" | "size" | "days">> &
  (
    | { clear?: true; proof: z.infer<typeof proof> }
    | { clear?: never; proof?: never }
  );
export type SharedHeap = Omit<ReportInput, "clientId"> & {
  id: string;
  reports: number;
  cleared: boolean;
  proof: z.infer<typeof proof> | null;
  updatedAt: string;
  firstSeen: string;
};
export type HeapList = { heaps: SharedHeap[]; serverTime: string };
export type HeapResult = { heap: SharedHeap };
