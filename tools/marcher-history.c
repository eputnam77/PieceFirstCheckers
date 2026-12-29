
// ---- PieceFirst Checkers addition (appended to Marcher's src/wasm API) ----
// Marcher assumes every position it is asked about was reached in one game, and
// remembers them to spot repetitions. A coach also asks about moves that were
// never played, so here the page says what the game's history is, before each
// search: clear it, then add the positions already played, oldest first.
EMSCRIPTEN_KEEPALIVE
void pf_history_clear(void){
    GAME_HISTORY_LEN = 0;
    LAST_TOTAL_PIECES = 64; // more than any board holds, so the engine never clears it by itself
}

EMSCRIPTEN_KEEPALIVE
void pf_history_add(unsigned long long p1, unsigned long long p2,
                    unsigned long long p1k, unsigned long long p2k, int player){
    struct hash_table* table = init_hash_table(1ll << TT_ENTRIES_LOG2);
    unsigned long long hash = get_hash(p1, p2, p1k, p2k, table);
    if (player == 2) hash ^= table->piece_hash_diff[SIDE_KEY_INDEX];
    if (GAME_HISTORY_LEN < GAME_HISTORY_MAX) GAME_HISTORY[GAME_HISTORY_LEN++] = hash;
}

static void wasm_on_iteration(int depth, int ext, int score){ (void)depth; (void)ext; (void)score; }
