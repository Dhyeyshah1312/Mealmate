import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorPanel } from '@/app/pages/RouteError';
import { clearCookSession, loadSavedMenu, saveCookSession, saveMenu } from '@/features/cook/api';
import type { CookMenu } from '@/features/cook/api';
import { API_CACHE, clearCachedData, initInstallPrompt, isChunkLoadError, isIos } from '@/lib/pwa';
import { InstallAppCard, InstallHint } from './InstallApp';
import { OfflineBanner } from './OfflineBanner';
import { UpdateBanner } from './UpdateBanner';

const sw = vi.hoisted(() => ({
  needRefresh: false,
  setNeedRefresh: vi.fn(),
  updateServiceWorker: vi.fn(async () => {}),
}));
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [sw.needRefresh, sw.setNeedRefresh],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: sw.updateServiceWorker,
  }),
}));

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
  window.dispatchEvent(new Event(value ? 'online' : 'offline'));
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});
afterEach(() => setOnline(true));

describe('update banner', () => {
  it('is hidden until a new version is waiting', () => {
    sw.needRefresh = false;
    render(<UpdateBanner />);
    expect(screen.queryByTestId('update-banner')).toBeNull();
  });

  it('activates the new version only when the person chooses Update', async () => {
    sw.needRefresh = true;
    const user = userEvent.setup();
    render(<UpdateBanner />);
    expect(screen.getByText('A new version of MealMate is available.')).toBeInTheDocument();
    expect(sw.updateServiceWorker).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Later' }));
    expect(sw.setNeedRefresh).toHaveBeenCalledWith(false);
    await user.click(screen.getByRole('button', { name: 'Update' }));
    expect(sw.updateServiceWorker).toHaveBeenCalledWith(true);
  });
});

describe('offline banner', () => {
  it('follows the browser online status', () => {
    render(<OfflineBanner />);
    expect(screen.queryByTestId('offline-banner')).toBeNull();
    act(() => setOnline(false));
    expect(screen.getByTestId('offline-banner')).toHaveTextContent(/offline/i);
    act(() => setOnline(true));
    expect(screen.queryByTestId('offline-banner')).toBeNull();
  });
});

describe('install', () => {
  it('shows the manual hint by default and nothing on the dashboard', () => {
    render(
      <>
        <InstallAppCard />
        <InstallHint />
      </>,
    );
    expect(screen.getByTestId('install-card')).toHaveTextContent(/browser.s menu/);
    expect(screen.queryByTestId('install-hint')).toBeNull();
  });

  it('uses the captured install prompt, and the hint can be dismissed for good', async () => {
    initInstallPrompt();
    const prompt = vi.fn(async () => {});
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    const user = userEvent.setup();
    const { unmount } = render(
      <>
        <InstallAppCard />
        <InstallHint />
      </>,
    );
    expect(screen.getByTestId('install-hint')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss install suggestion' }));
    expect(screen.queryByTestId('install-hint')).toBeNull();
    expect(localStorage.getItem('mealmate.install-hint-dismissed')).toBe('1');
    await user.click(screen.getByRole('button', { name: 'Install MealMate' }));
    expect(prompt).toHaveBeenCalledTimes(1);
    // A prompt can be used once; then the card falls back to the manual hint.
    expect(await screen.findByText(/browser.s menu/)).toBeInTheDocument();
    unmount();
    act(() => window.dispatchEvent(new Event('appinstalled')));
    render(<InstallAppCard />);
    expect(screen.getByTestId('install-card')).toHaveTextContent('installed on this device');
  });

  it('detects iPhone and iPad', () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get');
    ua.mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    expect(isIos()).toBe(true);
    ua.mockReturnValue('Mozilla/5.0 (Linux; Android 15; Pixel 7)');
    expect(isIos()).toBe(false);
    ua.mockRestore();
  });
});

describe('offline data and errors', () => {
  it('sign-out clears the offline API cache', async () => {
    const del = vi.fn(async () => true);
    vi.stubGlobal('caches', { delete: del });
    await clearCachedData();
    expect(del).toHaveBeenCalledWith(API_CACHE);
    vi.unstubAllGlobals();
  });

  it('recognises an outdated lazy chunk and explains it without technical text', () => {
    const chunk = new TypeError(
      'Failed to fetch dynamically imported module: https://x/assets/PlannerPage-abc.js',
    );
    expect(isChunkLoadError(chunk)).toBe(true);
    expect(isChunkLoadError(new Error('boom'))).toBe(false);
    render(<ErrorPanel error={chunk} />);
    expect(screen.getByText('MealMate has been updated')).toBeInTheDocument();
    expect(screen.queryByText(/assets/)).toBeNull();
  });

  it('keeps technical details folded away for other errors', () => {
    render(<ErrorPanel error={new Error('boom')} />);
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByText('Details')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  it('the Cook View keeps the last menu per session and forgets it on close', () => {
    const menu = { status: 'ok', household_name: 'Shah', days: [] } as unknown as CookMenu;
    saveCookSession('s1');
    saveMenu('s1', menu);
    expect(loadSavedMenu('s1')?.menu).toEqual(menu);
    expect(loadSavedMenu('other')).toBeNull();
    clearCookSession();
    expect(loadSavedMenu('s1')).toBeNull();
  });
});
