import { TicTacToeState } from '../types.js';

export const WIN_LINES: [number, number, number][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function createInitialTicTacToeState(): TicTacToeState {
  return {
    kind: 'tictactoe',
    board: Array(9).fill(null),
    frozenCells: [],
    roundNumber: 1,
    targetWins: 2, // Best of 3 (first to 2 wins, or 3 with Double Score!)
    roundScores: [0, 0],
    winningLine: null,
    phase: 'playing',
    selectedCell: null,
    extraTurnPending: false,
    doubleScoreActive: false,
    activePowerUp: null,
    powerUpCharges: {
      0: { extra_turn: 1, freeze_move: 1, double_score: 1 },
      1: { extra_turn: 1, freeze_move: 1, double_score: 1 },
    },
  };
}

export function findWinningLine(board: (number | null)[]): { winner: number; line: number[] } | null {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] !== null && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a]!, line };
    }
  }
  return null;
}

export interface TttMoveOutcome {
  placed: boolean;
  roundWinner: number | null;
  isDraw: boolean;
  matchWinner: number | null;
  extraTurn: boolean;
  coinsEarned: number;
  banner: string | null;
}

export function placeTicTacToeMove(
  state: TicTacToeState,
  seatIndex: number,
  cellIndex: number
): TttMoveOutcome {
  if (state.phase !== 'playing' || cellIndex < 0 || cellIndex > 8) {
    return { placed: false, roundWinner: null, isDraw: false, matchWinner: null, extraTurn: false, coinsEarned: 0, banner: null };
  }
  if (state.board[cellIndex] !== null) {
    return { placed: false, roundWinner: null, isDraw: false, matchWinner: null, extraTurn: false, coinsEarned: 0, banner: null };
  }

  // Handle Freeze Move power-up: locks an empty cell with a glowing blue shield for 1 opponent turn!
  if (state.activePowerUp === 'freeze_move') {
    state.frozenCells = [cellIndex];
    state.activePowerUp = null;
    state.selectedCell = null;
    return {
      placed: true,
      roundWinner: null,
      isDraw: false,
      matchWinner: null,
      extraTurn: true, // Player still gets to place their X/O!
      coinsEarned: 500,
      banner: 'TILE FROZEN & SHIELDED! ❄️🛡️',
    };
  }

  if (state.frozenCells.includes(cellIndex)) {
    return { placed: false, roundWinner: null, isDraw: false, matchWinner: null, extraTurn: false, coinsEarned: 0, banner: null };
  }

  state.board[cellIndex] = seatIndex;
  state.selectedCell = null;
  // Clear opponent freeze once a valid move is made
  state.frozenCells = [];

  const extraTurn = state.activePowerUp === 'extra_turn';
  const doubleScore = state.activePowerUp === 'double_score' || state.doubleScoreActive;
  if (state.activePowerUp === 'double_score') {
    state.doubleScoreActive = true;
  }
  state.activePowerUp = null;

  const win = findWinningLine(state.board);
  if (win) {
    state.winningLine = win.line;
    const pts = doubleScore ? 2 : 1;
    state.roundScores[win.winner as 0 | 1] += pts;
    state.doubleScoreActive = false;

    const matchWinner = state.roundScores[win.winner as 0 | 1] >= state.targetWins ? win.winner : null;
    state.phase = matchWinner !== null ? 'finished' : 'round_over';

    return {
      placed: true,
      roundWinner: win.winner,
      isDraw: false,
      matchWinner,
      extraTurn: false,
      coinsEarned: matchWinner !== null ? 5000 : 2500,
      banner: matchWinner !== null ? 'WINNER! 3-IN-A-ROW! 🏆🔥' : 'ROUND WON! MATCH POINT!',
    };
  }

  const isDraw = state.board.every((c) => c !== null);
  if (isDraw) {
    state.phase = 'round_over';
    state.doubleScoreActive = false;
    return {
      placed: true,
      roundWinner: null,
      isDraw: true,
      matchWinner: null,
      extraTurn: false,
      coinsEarned: 500,
      banner: 'BLITZ DRAW! NEXT ROUND!',
    };
  }

  return {
    placed: true,
    roundWinner: null,
    isDraw: false,
    matchWinner: null,
    extraTurn,
    coinsEarned: 250,
    banner: extraTurn ? 'EXTRA TURN ACTIVATED! ⚡' : null,
  };
}

export function startNextTicTacToeRound(state: TicTacToeState): void {
  state.board = Array(9).fill(null);
  state.frozenCells = [];
  state.winningLine = null;
  state.selectedCell = null;
  state.roundNumber += 1;
  state.phase = 'playing';
  state.activePowerUp = null;
  state.doubleScoreActive = false;
}

export function chooseTicTacToeBotCell(state: TicTacToeState, botSeat: number): number {
  const oppSeat = botSeat === 0 ? 1 : 0;
  const open = state.board
    .map((v, i) => (v === null && !state.frozenCells.includes(i) ? i : -1))
    .filter((i) => i !== -1);

  if (open.length === 0) return 0;

  // 1. Immediate win
  for (const idx of open) {
    const copy = [...state.board];
    copy[idx] = botSeat;
    if (findWinningLine(copy)) return idx;
  }
  // 2. Block immediate opponent win
  for (const idx of open) {
    const copy = [...state.board];
    copy[idx] = oppSeat;
    if (findWinningLine(copy)) return idx;
  }
  // 3. Center
  if (open.includes(4) && Math.random() < 0.8) return 4;
  // 4. Corners
  const corners = [0, 2, 6, 8].filter((c) => open.includes(c));
  if (corners.length > 0 && Math.random() < 0.75) {
    return corners[Math.floor(Math.random() * corners.length)];
  }
  return open[Math.floor(Math.random() * open.length)];
}
