import {
  ARCHIVE_RECORDS,
  buildSlots,
  DEFAULT_PORTFOLIO_CATALOG,
  FIXED_SLOTS,
  type PortfolioCatalog,
  photoWarnings,
  SITE_CONCEPTS,
  specForPosition,
  validateCatalog,
} from './portfolio-catalog';

describe('portfolio catalog (ADR-0031 결정 1·2·8)', () => {
  it('has no problems in the shipped catalog', () => {
    expect(validateCatalog(DEFAULT_PORTFOLIO_CATALOG)).toEqual([]);
  });

  it('builds fixed slots, then concept and archive slots in catalog order (cover → photos)', () => {
    const keys = buildSlots(DEFAULT_PORTFOLIO_CATALOG).map((slot) => slot.key);

    expect(keys.slice(0, 6)).toEqual([
      'home-feature',
      'about-hero',
      'contact-side',
      'site-og',
      'concept-baekja-cover',
      'concept-baekja-photos',
    ]);
    expect(keys).toHaveLength(4 + SITE_CONCEPTS.length * 2 + ARCHIVE_RECORDS.length * 2);
    expect(keys).toContain('archive-2026-11-baekja-photos');
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('uses the max counts of decision 2', () => {
    const byKey = new Map(buildSlots(DEFAULT_PORTFOLIO_CATALOG).map((slot) => [slot.key, slot]));

    expect(byKey.get('home-feature')).toMatchObject({ kind: 'group', maxCount: 3 });
    expect(byKey.get('concept-baekja-photos')).toMatchObject({ kind: 'group', maxCount: 8 });
    expect(byKey.get('archive-2026-07-garden-photos')).toMatchObject({
      kind: 'group',
      maxCount: 40,
    });

    for (const key of ['about-hero', 'contact-side', 'site-og', 'concept-baekja-cover']) {
      expect(byKey.get(key)).toMatchObject({ kind: 'single', maxCount: 1 });
    }
  });

  it('allows a mobile image and a share image only where the ADR says', () => {
    const slots = buildSlots(DEFAULT_PORTFOLIO_CATALOG);

    expect(slots.filter((slot) => slot.mobile).map((slot) => slot.key)).toEqual(['home-feature']);
    expect(slots.filter((slot) => slot.makesOg).map((slot) => slot.key)).toEqual([
      'home-feature',
      'site-og',
    ]);
    expect(slots.filter((slot) => !slot.hasAlt).map((slot) => slot.key)).toEqual(['site-og']);
  });

  it('reports bad ids, duplicates and unknown concepts', () => {
    const catalog: PortfolioCatalog = {
      archiveRecords: [
        { conceptId: 'nope', desc: null, id: 'rec-1', title: 'A' },
        { conceptId: null, desc: null, id: 'rec-1', title: 'B' },
        { conceptId: null, desc: null, id: '../etc', title: 'C' },
      ],
      concepts: [
        { components: [], id: 'Bad_Id', name: 'x' },
        { components: [], id: 'dup', name: 'x' },
        { components: [], id: 'dup', name: 'y' },
      ],
    };

    expect(validateCatalog(catalog)).toEqual(
      expect.arrayContaining([
        'concept id "Bad_Id" has an invalid shape',
        'concept id "dup" is duplicated',
        'archive record "rec-1" refers to unknown concept "nope"',
        'archive record id "rec-1" is duplicated',
        'archive record id "../etc" has an invalid shape',
        'slot key "concept-dup-cover" is duplicated',
      ]),
    );
  });

  it('finds clashing slot keys made from different ids', () => {
    // 고정 자리 키와 겹칠 수 있는 id는 없지만, 같은 키가 두 번 만들어지면 잡는다.
    const catalog: PortfolioCatalog = {
      archiveRecords: [],
      concepts: [
        { components: [], id: 'a', name: 'a' },
        { components: [], id: 'a', name: 'b' },
      ],
    };

    expect(validateCatalog(catalog)).toContain('slot key "concept-a-photos" is duplicated');
    expect(FIXED_SLOTS.map((slot) => slot.key)).not.toContain('concept-a-cover');
  });
});

describe('photo warnings (ADR-0031 결정 8)', () => {
  const slots = new Map(buildSlots(DEFAULT_PORTFOLIO_CATALOG).map((slot) => [slot.key, slot]));
  const home = slots.get('home-feature')!;
  const conceptPhotos = slots.get('concept-baekja-photos')!;
  const contact = slots.get('contact-side')!;

  it('warns when either side is under the minimum', () => {
    expect(photoWarnings(home.specs[0], 1920, 1080)).toEqual([]);
    expect(photoWarnings(home.specs[0], 1919, 1080)).toEqual(['small']);
    expect(photoWarnings(home.specs[0], 4000, 1000)).toEqual(['small']);
  });

  it('warns about the orientation but not for squares', () => {
    expect(photoWarnings(home.specs[0], 1080, 1920)).toEqual(['portrait']);
    expect(photoWarnings(home.specs[0], 900, 1600)).toEqual(['small', 'portrait']);
    expect(photoWarnings(contact.specs[0], 3000, 2000)).toEqual(['landscape']);
    expect(photoWarnings(contact.specs[0], 3000, 3000)).toEqual([]);
  });

  it('uses the first-photo rule only for position 1 of concept photos', () => {
    expect(specForPosition(conceptPhotos, 1)).toMatchObject({ orientation: 'landscape' });
    expect(specForPosition(conceptPhotos, 2)).toMatchObject({ orientation: 'portrait' });
    expect(specForPosition(home, 3)).toBe(home.specs[0]);
  });

  it('checks the mobile image against its own rule', () => {
    expect(photoWarnings(home.mobile!.spec, 1080, 1920)).toEqual([]);
    expect(photoWarnings(home.mobile!.spec, 1920, 1080)).toEqual(['landscape']);
    expect(photoWarnings(home.mobile!.spec, 700, 1334)).toEqual(['small']);
  });
});
