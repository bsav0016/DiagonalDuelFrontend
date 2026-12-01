import {
    ASK_DELAY_MS, EMPTY_REVIEW_STATE, MAX_ASKS, MIN_DAYS_BETWEEN_ASKS, MIN_DAYS_SINCE_FIRST_WIN, MIN_WINS,
    maybeAskAfterWin, parseReviewState, recordWin, shouldAskForReview, type ReviewState,
} from '../reviewPrompt';

let mockStore: Record<string, string> = {};
const mockIsAvailable = jest.fn();
const mockHasAction = jest.fn();
const mockRequestReview = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (k: string) => (k in mockStore ? mockStore[k] : null)),
    setItem: jest.fn(async (k: string, v: string) => { mockStore[k] = v; }),
}));
jest.mock('expo-store-review', () => ({
    isAvailableAsync: (...a: unknown[]) => mockIsAvailable(...a),
    hasAction: (...a: unknown[]) => mockHasAction(...a),
    requestReview: (...a: unknown[]) => mockRequestReview(...a),
}));

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 1);
const state = (over: Partial<ReviewState> = {}): ReviewState => ({ firstWinAt: T0, wins: MIN_WINS, askedAt: [], ...over });

describe('recordWin', () => {
    it('counts wins and remembers when the first one was, without changing the state it was given', () => {
        const first = recordWin(EMPTY_REVIEW_STATE, T0);
        expect(first).toEqual({ firstWinAt: T0, wins: 1, askedAt: [] });
        expect(recordWin(first, T0 + DAY).firstWinAt).toBe(T0);
        expect(recordWin(first, T0 + DAY).wins).toBe(2);
        expect(EMPTY_REVIEW_STATE).toEqual({ firstWinAt: null, wins: 0, askedAt: [] });
    });
});

describe('shouldAskForReview', () => {
    const later = T0 + MIN_DAYS_SINCE_FIRST_WIN * DAY;

    it('asks after enough wins over enough days', () => {
        expect(shouldAskForReview(state(), later)).toBe(true);
    });

    it('does not ask before the third win, before the fifth day, or with nothing recorded', () => {
        expect(shouldAskForReview(state({ wins: MIN_WINS - 1 }), later)).toBe(false);
        expect(shouldAskForReview(state(), later - 1)).toBe(false);
        expect(shouldAskForReview(EMPTY_REVIEW_STATE, later)).toBe(false);
        expect(shouldAskForReview(state({ firstWinAt: null }), later)).toBe(false);
    });

    it('waits 120 days between asks and stops after three asks', () => {
        const asked = later;
        expect(shouldAskForReview(state({ askedAt: [asked] }), asked + MIN_DAYS_BETWEEN_ASKS * DAY - 1)).toBe(false);
        expect(shouldAskForReview(state({ askedAt: [asked] }), asked + MIN_DAYS_BETWEEN_ASKS * DAY)).toBe(true);
        const three = [1, 2, 3].map((i) => T0 + i * 200 * DAY);
        expect(three).toHaveLength(MAX_ASKS);
        expect(shouldAskForReview(state({ askedAt: three }), T0 + 5000 * DAY)).toBe(false);
    });
});

describe('parseReviewState', () => {
    it('reads what it wrote and ignores anything else', () => {
        const s = state({ askedAt: [T0] });
        expect(parseReviewState(JSON.stringify(s))).toEqual(s);
        for (const bad of [null, '', 'nope', '[]', '{}', JSON.stringify({ ...s, wins: -1 }), JSON.stringify({ ...s, wins: 1.5 }),
            JSON.stringify({ ...s, askedAt: ['x'] }), JSON.stringify({ ...s, firstWinAt: 'yesterday' })]) {
            expect(parseReviewState(bad)).toEqual(EMPTY_REVIEW_STATE);
        }
    });

    it('keeps only the last three asks', () => {
        const parsed = parseReviewState(JSON.stringify(state({ askedAt: [1, 2, 3, 4, 5] })));
        expect(parsed.askedAt).toEqual([3, 4, 5]);
    });
});

describe('maybeAskAfterWin', () => {
    const globals = globalThis as unknown as { __DEV__: boolean };
    let wasDev: boolean;
    beforeEach(() => {
        wasDev = globals.__DEV__;
        globals.__DEV__ = false;
        mockStore = {};
        jest.clearAllMocks();
        mockIsAvailable.mockResolvedValue(true);
        mockHasAction.mockResolvedValue(true);
        mockRequestReview.mockResolvedValue(undefined);
    });
    afterEach(() => { globals.__DEV__ = wasDev; });

    const stored = () => JSON.parse(mockStore.reviewPrompt) as ReviewState;

    it('counts the win and does not ask on the first one', async () => {
        expect(await maybeAskAfterWin(T0, 0)).toBe(false);
        expect(stored()).toEqual({ firstWinAt: T0, wins: 1, askedAt: [] });
        expect(mockRequestReview).not.toHaveBeenCalled();
    });

    it('asks once on the third win after five days, records the ask first, and then waits', async () => {
        mockStore.reviewPrompt = JSON.stringify({ firstWinAt: T0, wins: 2, askedAt: [] });
        const now = T0 + 6 * DAY;
        expect(await maybeAskAfterWin(now, 0)).toBe(true);
        expect(mockRequestReview).toHaveBeenCalledTimes(1);
        expect(stored()).toEqual({ firstWinAt: T0, wins: 3, askedAt: [now] });
        expect(await maybeAskAfterWin(now + DAY, 0)).toBe(false);
        expect(mockRequestReview).toHaveBeenCalledTimes(1);
        expect(stored().wins).toBe(4);
    });

    it('does not ask when the store cannot show the dialog, and does not use up the ask', async () => {
        mockStore.reviewPrompt = JSON.stringify({ firstWinAt: T0, wins: 2, askedAt: [] });
        mockHasAction.mockResolvedValue(false);
        expect(await maybeAskAfterWin(T0 + 6 * DAY, 0)).toBe(false);
        expect(stored().askedAt).toEqual([]);
        mockHasAction.mockResolvedValue(true);
        mockIsAvailable.mockResolvedValue(false);
        expect(await maybeAskAfterWin(T0 + 7 * DAY, 0)).toBe(false);
        expect(mockRequestReview).not.toHaveBeenCalled();
    });

    it('never throws and does nothing in development', async () => {
        mockStore.reviewPrompt = JSON.stringify({ firstWinAt: T0, wins: 2, askedAt: [] });
        mockRequestReview.mockRejectedValue(new Error('store down'));
        await expect(maybeAskAfterWin(T0 + 6 * DAY, 0)).resolves.toBe(false);
        globals.__DEV__ = true;
        mockStore = {};
        expect(await maybeAskAfterWin(T0, 0)).toBe(false);
        expect(mockStore.reviewPrompt).toBeUndefined();
    });

    it('pauses before the dialog so the win is seen first', async () => {
        expect(ASK_DELAY_MS).toBeGreaterThanOrEqual(1000);
        jest.useFakeTimers();
        try {
            mockStore.reviewPrompt = JSON.stringify({ firstWinAt: T0, wins: 2, askedAt: [] });
            const pending = maybeAskAfterWin(T0 + 6 * DAY, 1500);
            await jest.advanceTimersByTimeAsync(1000);
            expect(mockRequestReview).not.toHaveBeenCalled();
            await jest.advanceTimersByTimeAsync(600);
            expect(await pending).toBe(true);
            expect(mockRequestReview).toHaveBeenCalledTimes(1);
        } finally {
            jest.useRealTimers();
        }
    });
});
