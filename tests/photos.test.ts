// @vitest-environment jsdom
// Photo uploads (draft PR #1, brought into this branch): a phone photo is shrunk before it is
// stored, and the Add screen refuses a photo that would overflow localStorage instead of
// silently losing it.
import { describe, it, expect, beforeEach } from 'vitest';
import { hasRoomFor, PhotoError, scaledSize, shrinkPhoto } from '../src/lib/photos';

describe('shrinking photos before they are stored', () => {
  it('scales a 12 MP phone photo down to a 1200 px longest edge, keeping its shape', () => {
    expect(scaledSize(4032, 3024)).toEqual({ width: 1200, height: 900 });
    expect(scaledSize(3024, 4032)).toEqual({ width: 900, height: 1200 });
  });

  it('never enlarges a small photo', () => {
    expect(scaledSize(640, 480)).toEqual({ width: 640, height: 480 });
  });

  it('refuses a file that is not a photo with a plain message', async () => {
    const pdf = new File(['%PDF'], 'receipt.pdf', { type: 'application/pdf' });
    await expect(shrinkPhoto(pdf)).rejects.toBeInstanceOf(PhotoError);
    await expect(shrinkPhoto(pdf)).rejects.toThrow(/isn't a photo/);
  });
});

describe('checking for room before saving', () => {
  beforeEach(() => localStorage.clear());

  it('says yes for a normal shrunk photo in an empty closet', () => {
    expect(hasRoomFor('x'.repeat(200_000))).toBe(true);
  });

  it('says no once the closet is close to the browser limit', () => {
    localStorage.setItem('fitcheck-wardrobe', 'x'.repeat(4_400_000));
    expect(hasRoomFor('x'.repeat(200_000))).toBe(false);
  });
});
