import { db } from './database';

test('le schéma contient exactement les 10 tables de SPEC §3', () => {
  expect(db.tables.map((t) => t.name).sort()).toEqual([
    'appSettings',
    'cardProgress',
    'cards',
    'dailyActivity',
    'hierarchyNodes',
    'installedDecks',
    'media',
    'questions',
    'studySessions',
    'studySheets',
  ]);
});

test('versionchange ferme la base et émet reviso:db-outdated', () => {
  const spy = vi.fn();
  window.addEventListener('reviso:db-outdated', spy);
  try {
    db.on('versionchange').fire(new Event('versionchange') as IDBVersionChangeEvent);
    expect(spy).toHaveBeenCalledOnce();
    expect(db.isOpen()).toBe(false);
  } finally {
    window.removeEventListener('reviso:db-outdated', spy);
  }
});
