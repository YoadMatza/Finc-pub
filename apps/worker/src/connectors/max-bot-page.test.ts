import { describe, expect, it } from 'vitest';
import { isMaxBotPage } from './scrape.js';

describe('isMaxBotPage', () => {
  it("recognises Max's bot-protection page by its text", () => {
    const text = 'We apologize for the inconvenience...\n...but your activity and behavior on this site made us think that you are a bot.\nIncident ID: x';
    expect(isMaxBotPage('https://www.max.co.il/login', text)).toBe(true);
    expect(isMaxBotPage('https://www.max.co.il/login', 'ANOMALY DETECTED')).toBe(true);
  });

  it('recognises the bot-check host by URL even before the text loads', () => {
    expect(isMaxBotPage('https://validate.perfdrive.com/?ssa=1', '')).toBe(true);
  });

  it('leaves the normal login and home pages alone', () => {
    expect(isMaxBotPage('https://www.max.co.il/login', 'כניסה ללקוחות פרטיים')).toBe(false);
    expect(isMaxBotPage('https://www.max.co.il/homepage/personal', 'שלום')).toBe(false);
  });
});
