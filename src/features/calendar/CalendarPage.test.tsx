import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/routes';
import { resolveProvisionalBasic } from '@/domain/calendar/conventions';
import type { Coverage, Holiday, HolidayType } from '@/domain/calendar/holidays';
import type { StoredJainEntry } from '@/domain/calendar/provider';
import { PARVA_LABEL } from '@/domain/calendar/conventions';
import { PAKSHA_LABEL } from '@/domain/calendar/tithi';
import { addDays } from '@/lib/dates';
import { fakeMembership, fakePreferences, readyHousehold, TestProviders } from '@/test/fakes';

const calendarApi = vi.hoisted(() => ({
  fetchJainEntries: vi.fn(),
  fetchObservances: vi.fn(),
  fetchHolidays: vi.fn(),
  fetchCoverage: vi.fn(),
  verifyCalculatedDate: vi.fn(),
  addManualDate: vi.fn(),
  moveProtectedDate: vi.fn(),
  removeProtectedDate: vi.fn(),
  addObservance: vi.fn(),
  removeObservance: vi.fn(),
  importJainCalendar: vi.fn(),
}));
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...calendarApi,
}));

const householdApi = vi.hoisted(() => ({ fetchPreferences: vi.fn() }));
vi.mock('@/features/household/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...householdApi,
}));

const plannerApi = vi.hoisted(() => ({ fetchPlans: vi.fn() }));
vi.mock('@/features/planner/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...plannerApi,
}));
const inventoryApi = vi.hoisted(() => ({ fetchCatalogue: vi.fn() }));
vi.mock('@/features/inventory/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...inventoryApi,
}));

const HID = fakeMembership().household.id;
const AHMEDABAD = {
  latitude: 23.0225,
  longitude: 72.5714,
  timezone: 'Asia/Kolkata',
  sunrise: 'upper_limb_refraction' as const,
};

const source = {
  title: 'DoPT OM',
  publisher: 'DoPT',
  url: 'https://dopt.gov.in/x',
  official: true,
};
const holiday = (
  date: string,
  name: string,
  type: HolidayType,
  verified = true,
  region: Holiday['region'] = 'IN',
): Holiday => ({
  id: `${date}-${name}-${type}`,
  date,
  name,
  type,
  region,
  description: null,
  verified,
  source: verified ? source : { ...source, publisher: 'News site', official: false },
});

const coverage2026: Coverage[] = (
  [
    ['IN', 'national'],
    ['IN', 'central_gazetted'],
    ['IN-GJ', 'state_public'],
    ['IN-GJ', 'optional'],
    ['IN-GJ', 'bank'],
  ] as const
)
  .map(([region, type]): Coverage => ({
    year: 2026,
    region,
    type,
    verified: true,
    complete: true,
    notes: null,
  }))
  // As on the live project: these two lists are verified but partial.
  .concat(
    {
      year: 2026,
      region: 'IN',
      type: 'optional',
      verified: true,
      complete: false,
      notes: 'The 3 optional holidays chosen locally for Ahmedabad are not included.',
    },
    {
      year: 2026,
      region: 'IN-GJ',
      type: 'festival',
      verified: true,
      complete: false,
      notes: 'Only festivals named in the GAD notification',
    },
  );

// Every calculated parva date in December 2026 (both pakshas) for Ahmedabad.
const decParvas = resolveProvisionalBasic('2026-12-01', '2026-12-31', AHMEDABAD);

beforeEach(() => {
  // Wednesday 9 Dec 2026, 10:00 IST.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T04:30:00Z'));
  vi.clearAllMocks();
  householdApi.fetchPreferences.mockResolvedValue(fakePreferences());
  calendarApi.fetchJainEntries.mockResolvedValue([]);
  calendarApi.fetchObservances.mockResolvedValue([]);
  calendarApi.fetchHolidays.mockResolvedValue([
    holiday('2026-12-25', 'Christmas Day', 'central_gazetted'),
    holiday('2026-12-25', 'Christmas Day', 'state_public', true, 'IN-GJ'),
    holiday('2026-12-24', 'Christmas Eve', 'optional', false),
    holiday('2026-12-26', 'Bank closing', 'bank', true, 'IN-GJ'),
  ]);
  calendarApi.fetchCoverage.mockResolvedValue(coverage2026);
  calendarApi.verifyCalculatedDate.mockResolvedValue(undefined);
  calendarApi.importJainCalendar.mockResolvedValue({
    inserted: 2,
    updated: 0,
    unchanged: 0,
    conflicts: [],
  });
  plannerApi.fetchPlans.mockResolvedValue([]);
  inventoryApi.fetchCatalogue.mockResolvedValue({
    categories: [],
    dishes: [],
    tags: [],
    favouriteIds: new Set(),
  });
});

afterEach(() => {
  vi.useRealTimers();
});

function renderCalendar(
  role: 'admin' | 'member' | 'cook' = 'admin',
  path = '/calendar',
  over = {},
) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <TestProviders household={readyHousehold([fakeMembership(over, role)])}>
      <RouterProvider router={router} />
    </TestProviders>,
  );
  return router;
}

const cell = (date: string) => screen.findByTestId(`day-${date}`);

describe('calendar month view', () => {
  it('shows the month from the household week start, today, and the Sunday cook holiday', async () => {
    renderCalendar();
    expect(await screen.findByTestId('calendar-title')).toHaveTextContent('December 2026');
    const grid = await screen.findByTestId('month-grid');
    const cells = within(grid).getAllByRole('gridcell');
    expect(cells).toHaveLength(35); // Mon 30 Nov – Sun 3 Jan
    expect(within(cells[0]!).getByRole('button')).toHaveAttribute('data-testid', 'day-2026-11-30');
    expect(await cell('2026-12-09')).toHaveAttribute('aria-current', 'date');
    expect((await cell('2026-12-13')).getAttribute('aria-label')).toMatch(/Cook Holiday/);
    expect((await cell('2026-12-14')).getAttribute('aria-label')).not.toMatch(/Cook Holiday/);
  });

  it('highlights exactly the calculated Pacham/Atham/Chovdas dates, all labelled provisional', async () => {
    renderCalendar();
    await screen.findByTestId('month-grid');
    expect(decParvas.length).toBeGreaterThanOrEqual(5);
    const parvaDates = new Set(decParvas.map((p) => p.date));
    for (let d = 1; d <= 31; d++) {
      const date = `2026-12-${String(d).padStart(2, '0')}`;
      const label = (await cell(date)).getAttribute('aria-label')!;
      const expected = decParvas.filter((p) => p.date === date);
      for (const p of expected) {
        expect(label).toContain(`${PAKSHA_LABEL[p.paksha]} ${PARVA_LABEL[p.parva]}`);
        expect(label).toMatch(/Provisional/);
      }
      if (!parvaDates.has(date)) {
        expect(label).not.toMatch(/Pacham|Atham|Chovdas|Provisional/);
      }
      // Every day still has its plain tithi.
      expect(label).toMatch(/tithi (Sud|Vad) \d+|tithi Poonam|tithi Amas/);
    }
  });

  it('shows only the chosen holiday types and marks unverified ones', async () => {
    renderCalendar();
    expect((await cell('2026-12-25')).getAttribute('aria-label')).toMatch(/Christmas Day/);
    expect((await cell('2026-12-24')).getAttribute('aria-label')).toMatch(
      /Christmas Eve, unverified/,
    );
    // Bank holidays are off by default.
    expect((await cell('2026-12-26')).getAttribute('aria-label')).not.toMatch(/Bank closing/);
  });

  it('warns when a visible year has no holiday data loaded', async () => {
    renderCalendar();
    const notices = await screen.findByTestId('coverage-notices');
    expect(notices).toHaveTextContent(/2027: holiday data not loaded yet/);
    expect(notices).toHaveTextContent(/not a complete list/);
    // 2026 is loaded; partial lists are flagged as partial, never as missing.
    expect(notices).toHaveTextContent(/Partial list only for 2026: Festivals \(Gujarat\)/);
    expect(notices).not.toHaveTextContent(/2026: holiday data not loaded/);
  });

  it('says the central optional list lacks the Ahmedabad local picks (audit issue 1)', async () => {
    renderCalendar();
    const notices = await screen.findByTestId('coverage-notices');
    expect(within(notices).getByText('Some holiday lists are incomplete:')).toBeVisible();
    expect(notices).toHaveTextContent(
      /Partial list only for 2026: Optional \/ restricted holidays \(India \(central government\)\) — The 3 optional holidays chosen locally for Ahmedabad are not included/,
    );
  });

  it('an unverified holiday is marked differently from a verified one on every screen size (audit issue 3)', async () => {
    calendarApi.fetchHolidays.mockResolvedValue([
      holiday('2026-12-25', 'Christmas Day', 'state_public', true, 'IN-GJ'),
      holiday('2026-12-28', 'Reported public holiday', 'state_public', false, 'IN-GJ'),
    ]);
    const user = userEvent.setup();
    renderCalendar();
    const verified = await cell('2026-12-25');
    const unverified = await cell('2026-12-28');
    // Phone markers: filled dot vs hollow ring.
    expect(verified.querySelector('[data-marker="holiday"]')).not.toBeNull();
    expect(verified.querySelector('[data-marker="unverified-holiday"]')).toBeNull();
    expect(unverified.querySelector('[data-marker="holiday"]')).toBeNull();
    expect(unverified.querySelectorAll('[data-marker="unverified-holiday"]')).toHaveLength(2); // phone + desktop
    // Desktop text: never in the public-holiday colour, and says so.
    expect(within(unverified).getByText(/Reported public holiday/)).toHaveTextContent(
      '(unverified)',
    );
    expect(within(unverified).getByText(/Reported public holiday/).className).not.toMatch(
      /terracotta/,
    );
    // The day number is only emphasised for a verified public holiday.
    expect(within(verified).getByText('25').className).toMatch(/terracotta/);
    expect(within(unverified).getByText('28').className).not.toMatch(/terracotta/);
    expect(unverified.getAttribute('aria-label')).toMatch(/Reported public holiday, unverified/);
    await user.click(unverified);
    const detail = await screen.findByTestId('day-detail');
    expect(within(detail).getByText('Unverified')).toBeInTheDocument();
    expect(within(detail).getByText('Gujarat').className).not.toMatch(/terracotta/);
  });

  it('moves between months and back to today', async () => {
    const user = userEvent.setup();
    renderCalendar();
    await screen.findByTestId('month-grid');
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByTestId('calendar-title')).toHaveTextContent('January 2027');
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByTestId('calendar-title')).toHaveTextContent('November 2026');
    await user.click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByTestId('calendar-title')).toHaveTextContent('December 2026');
  });
});

describe('selected day', () => {
  it('shows tithi, sunrise, holidays with their sources, and meals', async () => {
    const user = userEvent.setup();
    renderCalendar();
    await user.click(await cell('2026-12-25'));
    const detail = await screen.findByTestId('day-detail');
    expect(detail).toHaveTextContent('Friday, 25 December 2026');
    expect(detail).toHaveTextContent(/Tithi at sunrise: (Sud|Vad) \d+ · /);
    expect(detail).toHaveTextContent(/Sunrise \d{1,2}:\d{2}\s?am · Ahmedabad, Gujarat/i);
    expect(within(detail).getByText('Christmas Day')).toBeInTheDocument();
    expect(within(detail).getByText('Central')).toBeInTheDocument();
    expect(within(detail).getByText('Gujarat')).toBeInTheDocument();
    expect(within(detail).getAllByRole('link', { name: /DoPT/ })[0]).toHaveAttribute(
      'href',
      'https://dopt.gov.in/x',
    );
    expect(within(detail).getByRole('link', { name: /Open in planner/ })).toHaveAttribute(
      'href',
      '/planner?date=2026-12-25',
    );
  });

  it('an unverified holiday says so, and names its non-official source', async () => {
    const user = userEvent.setup();
    renderCalendar();
    await user.click(await cell('2026-12-24'));
    const detail = await screen.findByTestId('day-detail');
    expect(within(detail).getByText('Unverified')).toBeInTheDocument();
    expect(detail).toHaveTextContent('(not official)');
  });

  it('admins can verify a calculated parva date against the printed calendar', async () => {
    const user = userEvent.setup();
    const target = decParvas[0]!;
    renderCalendar('admin', `/calendar?date=${target.date}`);
    const card = await screen.findByTestId(`parva-${target.paksha}-${target.parva}`);
    expect(within(card).getByText(/Provisional/)).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Matches printed calendar' }));
    await vi.waitFor(() =>
      expect(calendarApi.verifyCalculatedDate).toHaveBeenCalledWith(
        HID,
        expect.objectContaining({ date: target.date, paksha: target.paksha, parva: target.parva }),
        'provisional_basic',
        AHMEDABAD,
      ),
    );
  });

  it('a protected date shows Verified, replaces the calculated one, and notes a mismatch', async () => {
    const target = decParvas[0]!;
    const moved = target.date === '2026-12-01' ? '2026-12-02' : '2026-12-01';
    const stored: StoredJainEntry = {
      id: 'e1',
      entry_date: moved,
      paksha: target.paksha,
      parva: target.parva,
      source: 'imported',
      notes: 'From the printed calendar',
      verified_at: '2026-12-03T00:00:00Z',
    };
    calendarApi.fetchJainEntries.mockResolvedValue([stored]);
    renderCalendar('admin', `/calendar?date=${moved}`);
    const card = await screen.findByTestId(`parva-${target.paksha}-${target.parva}`);
    expect(within(card).getByText('Verified')).toBeInTheDocument();
    expect(card).toHaveTextContent('Imported from printed calendar');
    expect(card).toHaveTextContent(/The calculation gives/);
    expect(within(card).getByRole('button', { name: 'Move date' })).toBeInTheDocument();
    expect(card).toHaveTextContent(/This verified date is the one observed/);
  });

  it('the superseded calculation stays visible on its own day, not highlighted (audit issue 5)', async () => {
    const user = userEvent.setup();
    const target = decParvas.find((p) => p.date >= '2026-12-05')!;
    const moved = addDays(target.date, 1);
    calendarApi.fetchJainEntries.mockResolvedValue([
      {
        id: 'e1',
        entry_date: moved,
        paksha: target.paksha,
        parva: target.parva,
        source: 'manual',
        notes: null,
        verified_at: '2026-12-03T00:00:00Z',
      } satisfies StoredJainEntry,
    ]);
    renderCalendar('admin', `/calendar?date=${target.date}`);
    const name = `${PAKSHA_LABEL[target.paksha]} ${PARVA_LABEL[target.parva]}`;
    const calcCell = await cell(target.date);
    const label = calcCell.getAttribute('aria-label')!;
    expect(label).toContain(`calculated ${name} superseded by the protected date on`);
    expect(label).not.toMatch(/Provisional|Verified/);
    expect(calcCell.className).not.toMatch(/bg-saffron-50/);
    expect(calcCell.querySelector('[data-marker="superseded"]')).not.toBeNull();
    expect(within(calcCell).getByText(`${name} (calc.)`)).toBeInTheDocument();
    // The protected day is the highlighted one.
    const protectedCell = await cell(moved);
    expect(protectedCell.getAttribute('aria-label')).toContain(`${name}, Verified`);
    expect(protectedCell.className).toMatch(/bg-saffron-50/);
    // Detail of the calculated day: a reference note, no parva card, no verify button.
    const detail = await screen.findByTestId('day-detail');
    const note = within(detail).getByTestId(`superseded-${target.paksha}-${target.parva}`);
    expect(note).toHaveTextContent(`Calculated ${name} — superseded, for reference only`);
    expect(note).toHaveTextContent(/entered by an admin/);
    expect(within(detail).queryByTestId(`parva-${target.paksha}-${target.parva}`)).toBeNull();
    expect(within(detail).queryByRole('button', { name: 'Matches printed calendar' })).toBeNull();
    // And the week view says the same.
    await user.click(screen.getByRole('radio', { name: 'Week' }));
    expect(await screen.findByTestId('week-list')).toHaveTextContent(
      `Calculated ${name} — superseded by your date on`,
    );
  });

  it('a flagged calculated date is labelled "Provisional · Needs review" (audit issue 4)', async () => {
    const flagged = decParvas.find((p) => p.status === 'needs_review')!;
    expect(flagged).toBeDefined();
    renderCalendar('admin', `/calendar?date=${flagged.date}`);
    const card = await screen.findByTestId(`parva-${flagged.paksha}-${flagged.parva}`);
    expect(within(card).getByText('Provisional · Needs review')).toBeInTheDocument();
    expect((await cell(flagged.date)).getAttribute('aria-label')).toContain(
      `${PAKSHA_LABEL[flagged.paksha]} ${PARVA_LABEL[flagged.parva]}, Provisional · Needs review`,
    );
  });

  it('members see the same information without admin actions', async () => {
    const target = decParvas[0]!;
    renderCalendar('member', `/calendar?date=${target.date}`);
    const card = await screen.findByTestId(`parva-${target.paksha}-${target.parva}`);
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Import Jain calendar' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Add from printed calendar' }),
    ).not.toBeInTheDocument();
  });
});

describe('settings-driven behaviour', () => {
  it('only Sud pakshas are highlighted when Vad is turned off', async () => {
    householdApi.fetchPreferences.mockResolvedValue(fakePreferences({ jain_pakshas: ['sud'] }));
    renderCalendar();
    await screen.findByTestId('month-grid');
    for (const p of decParvas) {
      const label = (await cell(p.date)).getAttribute('aria-label')!;
      const name = `${PAKSHA_LABEL[p.paksha]} ${PARVA_LABEL[p.parva]}`;
      if (p.paksha === 'sud') expect(label).toContain(name);
      else expect(label).not.toContain(name);
    }
  });

  it('an unimplemented convention calculates no parva dates and says why', async () => {
    householdApi.fetchPreferences.mockResolvedValue(
      fakePreferences({ jain_convention_code: 'tapagachh_ek_tithi' }),
    );
    renderCalendar();
    expect(await screen.findByText(/convention is not implemented yet/)).toBeInTheDocument();
    for (const p of decParvas) {
      expect((await cell(p.date)).getAttribute('aria-label')).not.toMatch(/Provisional/);
    }
  });

  it('without a location, asks for one instead of guessing', async () => {
    renderCalendar('admin', '/calendar', { latitude: null, longitude: null });
    expect(await screen.findByText(/need the household's location/)).toBeInTheDocument();
    expect((await cell('2026-12-09')).getAttribute('aria-label')).not.toMatch(/tithi/);
  });
});

describe('week view', () => {
  it('lists the week with tithis and moves by week', async () => {
    const user = userEvent.setup();
    renderCalendar();
    await screen.findByTestId('month-grid');
    await user.click(screen.getByRole('radio', { name: 'Week' }));
    const list = await screen.findByTestId('week-list');
    expect(within(list).getAllByRole('button')).toHaveLength(7);
    expect(screen.getByTestId('calendar-title')).toHaveTextContent('7 – 13 Dec 2026');
    await user.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getByTestId('calendar-title')).toHaveTextContent('14 – 20 Dec 2026');
  });
});

describe('import from the printed calendar', () => {
  it('previews first, then imports', async () => {
    const user = userEvent.setup();
    renderCalendar();
    await user.click(await screen.findByRole('button', { name: 'Import Jain calendar' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      within(dialog).getByLabelText('…or paste the rows'),
      'date,paksha,parva,observance,notes\n2027-01-15,sud,atham,,\n2027-01-16,,,Example day,',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Check file' }));
    expect(await within(dialog).findByText('Preview — nothing saved yet')).toBeInTheDocument();
    expect(calendarApi.importJainCalendar).toHaveBeenLastCalledWith(
      HID,
      [
        { kind: 'parva', date: '2027-01-15', paksha: 'sud', parva: 'atham', notes: null },
        { kind: 'observance', date: '2027-01-16', name: 'Example day', notes: null },
      ],
      true,
    );
    await user.click(within(dialog).getByRole('button', { name: 'Import 2 dates' }));
    expect(await within(dialog).findByText('Import finished')).toBeInTheDocument();
    expect(calendarApi.importJainCalendar).toHaveBeenLastCalledWith(HID, expect.any(Array), false);
  });

  it('shows row errors and does not call the server', async () => {
    const user = userEvent.setup();
    renderCalendar();
    await user.click(await screen.findByRole('button', { name: 'Import Jain calendar' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      within(dialog).getByLabelText('…or paste the rows'),
      'date,paksha,parva\n2027-01-15,sud,dashami',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Check file' }));
    expect(await within(dialog).findByText(/Line 2:/)).toBeInTheDocument();
    expect(calendarApi.importJainCalendar).not.toHaveBeenCalled();
  });
});

describe('dashboard calendar card', () => {
  it("shows today's tithi and the next two weeks' parva dates and holidays", async () => {
    calendarApi.fetchHolidays.mockResolvedValue([
      holiday('2026-12-18', 'Test festival', 'optional', false),
      holiday('2026-12-24', 'Outside the window', 'optional'),
    ]);
    renderCalendar('admin', '/');
    const summary = await screen.findByTestId('calendar-summary');
    expect(summary).toHaveTextContent(/Tithi today: (Sud|Vad) \d+ · /);
    expect(summary).toHaveTextContent('Test festival');
    expect(summary).not.toHaveTextContent('Outside the window');
    expect(within(summary).getAllByText('Unverified').length).toBeGreaterThan(0);
    const soon = decParvas.filter((p) => p.date > '2026-12-09' && p.date <= '2026-12-23');
    expect(soon.length).toBeGreaterThan(0);
    expect(summary).toHaveTextContent(
      `${PAKSHA_LABEL[soon[0]!.paksha]} ${PARVA_LABEL[soon[0]!.parva]}`,
    );
  });
});

describe('planner link', () => {
  it('opens the planner on the week of the chosen date', async () => {
    renderCalendar('admin', '/planner?date=2026-12-25');
    expect(await screen.findByTestId('week-range')).toHaveTextContent('21 – 27 Dec 2026');
  });
});
