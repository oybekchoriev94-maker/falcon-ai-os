import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('UZI Templates and Definitions Integrity', () => {
  const defPath = path.join(__dirname, '../backend/constants/uzi_definitions.json');

  it('uzi_definitions.json exists and is valid JSON', () => {
    expect(fs.existsSync(defPath)).toBe(true);
    const content = fs.readFileSync(defPath, 'utf-8');
    const parsed = JSON.parse(content);
    expect(parsed).toBeDefined();
    expect(parsed.clinic_info).toBeDefined();
    expect(parsed.devices).toBeDefined();
    expect(parsed.templates).toBeDefined();
  });

  it('contains Oqtosh clinic info and official ultrasound devices', () => {
    const data = JSON.parse(fs.readFileSync(defPath, 'utf-8'));
    expect(data.clinic_info.name).toContain('Октош');
    expect(data.devices).toContain('MINDRAY CONSONA I9');
    expect(data.devices).toContain('RESONA I9');
    expect(data.devices).toContain('SAMSUNG RS80A');
  });

  it('contains all 8 clinical ultrasound templates from paper documents', () => {
    const data = JSON.parse(fs.readFileSync(defPath, 'utf-8'));
    const expectedKeys = [
      'obp',
      'ginekologiya',
      'pregnancy_1',
      'prenatal_screening',
      'prostata',
      'breast',
      'thyroid',
      'kidneys'
    ];

    for (const key of expectedKeys) {
      const template = data.templates[key];
      expect(template, `Template ${key} should exist`).toBeDefined();
      expect(template.title).toBeTruthy();
      expect(Array.isArray(template.fields)).toBe(true);
      expect(template.fields.length).toBeGreaterThan(3);

      // Verify each template has a conclusion field
      const conclusionField = template.fields.find(f => f.id === 'conclusion');
      expect(conclusionField, `Template ${key} must have conclusion field`).toBeDefined();
      expect(conclusionField.default).toBeTruthy();
    }
  });

  it('has valid normal baseline defaults for quick 1-click filling', () => {
    const data = JSON.parse(fs.readFileSync(defPath, 'utf-8'));
    const obp = data.templates.obp;
    const liverContours = obp.fields.find(f => f.id === 'liver_contours');
    expect(liverContours?.default).toBe('ровные, чёткие');

    const gineko = data.templates.ginekologiya;
    const uterusPos = gineko.fields.find(f => f.id === 'uterus_position');
    expect(uterusPos?.default).toBe('anteflexio-versio');

    const pregnancy = data.templates.pregnancy_1;
    const heart = pregnancy.fields.find(f => f.id === 'heartbeat');
    expect(heart?.default).toBe('ритмичное (150 уд/мин)');
  });
});
