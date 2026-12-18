/* Guard for map/la-thumbs.ts: the thumbnail paths it derives for the
 * heart-piece and seashell pins must be the very images the collection tabs
 * render, so the map and the tabs can never show different art for the same
 * collectible. The pins JSON is read through vite's glob so the test needs no
 * node APIs — the app tsconfig carries only vite/client types. */
import { describe, expect, it } from "vitest";
import { GAME_COLLECTIONS } from "../data/content/la";
import { pieceForMarker } from "../lib/la-map-sync";
import { thumbnailForMarker } from "./la-thumbs";

const pinsModules = import.meta.glob("../../public/la/markers/pins.json", {
  eager: true,
}) as Record<string, { default: unknown }>;
const pins = Object.values(pinsModules)[0].default as {
  layers?: { markers?: { id?: string }[] }[];
}[];

/* Every marker id the map fetches, in pins order. */
const pinIds = pins.flatMap((category) =>
  (category.layers ?? []).flatMap((layer) =>
    (layer.markers ?? [])
      .map((m) => m.id)
      .filter((id): id is string => !!id)
  )
);

/* The ids the two collections' pins use — the ones that wear a thumbnail. */
const thumbIds = pinIds.filter((id) => /^(Heart|Shell)\d{2}$/.test(id));

describe("thumbnailForMarker", () => {
  it("gives every heart/seashell pin the piece's own thumbnail", () => {
    // 32 heart pieces + 50 secret seashells.
    expect(thumbIds).toHaveLength(82);
    for (const id of thumbIds) {
      const path = thumbnailForMarker(id);
      expect(path, id).not.toBeNull();
      const mapped = pieceForMarker(id);
      expect(mapped, id).not.toBeNull();
      const collection = GAME_COLLECTIONS.find(
        (c) => c.id === mapped!.collection.id
      );
      const piece = collection?.heartPieces.find((p) => p.id === mapped!.pieceId);
      expect(piece, id).toBeDefined();
      expect(`/${path}`, id).toBe(piece!.image);
    }
  });

  it("covers every piece of both collections from its number alone", () => {
    for (const [collectionId, prefix] of [
      ["la-heartpieces", "Heart"],
      ["la-shells", "Shell"],
    ] as const) {
      const collection = GAME_COLLECTIONS.find((c) => c.id === collectionId);
      expect(collection, collectionId).toBeDefined();
      for (const piece of collection!.heartPieces) {
        const markerId = `${prefix}${String(piece.id).padStart(2, "0")}`;
        const path = thumbnailForMarker(markerId);
        expect(path, markerId).not.toBeNull();
        expect(`/${path}`, markerId).toBe(piece.image);
      }
    }
  });

  it("leaves every other marker's popup art-free", () => {
    for (const id of pinIds.filter((id) => !thumbIds.includes(id))) {
      expect(thumbnailForMarker(id), id).toBeNull();
    }
  });

  it("the frame every LA piece is shot in is uniform", () => {
    for (const collection of GAME_COLLECTIONS) {
      for (const piece of collection.heartPieces) {
        expect([piece.imageWidth, piece.imageHeight]).toEqual([400, 225]);
      }
    }
  });
});
