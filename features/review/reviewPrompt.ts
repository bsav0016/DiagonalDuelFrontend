// Asks for a store rating at a good moment only: right after a win, once the player has won a few games and has been
// playing for a few days, and rarely. The store limits requests as well (iOS shows the dialog at most three times a
// year), so this is deliberately more careful than it has to be. Wins against the computer and solved daily puzzles
// count. The state is a few numbers on the phone; nothing is sent anywhere.
//
// The rules are pure functions (tested); maybeAskAfterWin wraps AsyncStorage and the store and never throws, so a rating
// prompt can never get in the way of a win screen.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';

export const MIN_WINS = 3;
export const MIN_DAYS_SINCE_FIRST_WIN = 5;
export const MIN_DAYS_BETWEEN_ASKS = 120;
export const MAX_ASKS = 3;
/** Pause after the win so the player sees it before the store's dialog covers it. */
export const ASK_DELAY_MS = 1500;

const DAY_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY = 'reviewPrompt';

export interface ReviewState {
    /** When the first win was recorded (ms since 1970), or null before any. */
    firstWinAt: number | null;
    wins: number;
    /** When the store was asked, oldest first (ms since 1970). */
    askedAt: number[];
}

export const EMPTY_REVIEW_STATE: ReviewState = { firstWinAt: null, wins: 0, askedAt: [] };

/** Counts one more win. */
export function recordWin(state: ReviewState, now: number): ReviewState {
    return { ...state, firstWinAt: state.firstWinAt ?? now, wins: state.wins + 1 };
}

/** Whether to ask the store for a rating right now (call it just after recording a win). */
export function shouldAskForReview(state: ReviewState, now: number): boolean {
    if (state.wins < MIN_WINS || state.firstWinAt === null) return false;
    if (now - state.firstWinAt < MIN_DAYS_SINCE_FIRST_WIN * DAY_MS) return false;
    if (state.askedAt.length >= MAX_ASKS) return false;
    const last = state.askedAt[state.askedAt.length - 1];
    return last === undefined || now - last >= MIN_DAYS_BETWEEN_ASKS * DAY_MS;
}

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Reads stored data defensively: anything that is not the expected shape is ignored, never thrown on. */
export function parseReviewState(raw: string | null): ReviewState {
    if (!raw) return EMPTY_REVIEW_STATE;
    try {
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object') return EMPTY_REVIEW_STATE;
        const wins = data.wins;
        const first = data.firstWinAt;
        if (typeof wins !== 'number' || !Number.isInteger(wins) || wins < 0) return EMPTY_REVIEW_STATE;
        if (first !== null && !isTime(first)) return EMPTY_REVIEW_STATE;
        if (!Array.isArray(data.askedAt) || !data.askedAt.every(isTime)) return EMPTY_REVIEW_STATE;
        return { firstWinAt: first, wins, askedAt: data.askedAt.slice(-MAX_ASKS) };
    } catch {
        return EMPTY_REVIEW_STATE;
    }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Call when the player has just won. Counts the win and, if it is a good moment, asks the store for its rating dialog
 * (the store decides whether it really appears). Resolves to whether the store was asked. Never throws, and does
 * nothing in development.
 */
export async function maybeAskAfterWin(now: number = Date.now(), delayMs: number = ASK_DELAY_MS): Promise<boolean> {
    try {
        if (__DEV__) return false;
        const state = recordWin(parseReviewState(await AsyncStorage.getItem(STORAGE_KEY)), now);
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        if (!shouldAskForReview(state, now)) return false;
        if (!(await StoreReview.isAvailableAsync()) || !(await StoreReview.hasAction())) return false;
        // Record the ask first, so a crash or a slow dialog cannot lead to asking again straight away.
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, askedAt: [...state.askedAt, now].slice(-MAX_ASKS) }));
        if (delayMs > 0) await sleep(delayMs);
        await StoreReview.requestReview();
        return true;
    } catch {
        return false;
    }
}
