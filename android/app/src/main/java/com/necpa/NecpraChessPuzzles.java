package com.necpa;

/** Mate-in-1 puzzles (same set as the web arcade). Each position was checked offline to have at least one mating move; any mating move solves it. */
public final class NecpraChessPuzzles {
    private NecpraChessPuzzles() {}

    public static final String[] FENS = {
        "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
        "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w - - 0 1",
        "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b - - 0 1",
        "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1",
        "7k/8/5KQ1/8/8/8/8/8 w - - 0 1",
        "k7/8/1K6/8/8/8/8/7R w - - 0 1",
        "7k/5Kp1/8/8/8/8/8/6R1 w - - 0 1",
        "6k1/5ppp/8/8/8/8/1Q3PPP/6K1 w - - 0 1",
        "4k3/8/4K3/8/8/8/8/R7 w - - 0 1",
        "7k/8/6K1/8/8/8/8/1R6 w - - 0 1",
        "3k4/R7/3K4/8/8/8/8/8 w - - 0 1",
        "k7/2Q5/1K6/8/8/8/8/8 w - - 0 1",
        "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w - - 0 1",
        "6k1/8/6K1/8/8/8/8/7Q w - - 0 1",
        "7k/8/6K1/8/8/8/Q7/8 w - - 0 1",
        "1k6/ppp5/8/8/8/8/8/1K1R4 w - - 0 1",
        "r5k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
        "2k5/8/2K5/8/8/8/8/7R w - - 0 1",
        "k1K5/8/8/8/8/8/8/1R6 w - - 0 1",
        "7k/7p/p5pB/N7/3p3P/3n2PK/4R3/8 w - - 0 1",
        "8/8/8/8/5K2/7k/8/3Q4 w - - 0 1",
        "4k3/p6r/1p6/8/8/1Pr2nP1/5K2/5R2 b - - 0 1",
        "2b2q2/1p1p4/7r/8/2k5/8/N3K3/5r2 b - - 0 1",
        "5b1r/1pp1p3/5p2/4k2q/2P5/1P5P/r6P/4K3 b - - 0 1",
        "5k2/5p2/5P2/8/2R5/8/4K3/8 w - - 0 1",
        "r3kb2/2pnpp1P/8/p7/2P5/PP2Pb2/5P2/1qB1K3 b - - 0 1",
        "4k3/7p/1p2K3/7r/8/1n6/8/2r5 b - - 0 1",
        "8/8/8/8/8/5k2/1r6/5K2 b - - 0 1",
        "8/8/2p4k/5K2/p2B4/2P5/8/1R6 w - - 0 1",
        "2k5/8/2K5/PP5R/1P1PP3/8/8/8 w - - 0 1",
        "1r2k3/7R/1p6/p7/5p2/NP1K3P/4PP2/6R1 w - - 0 1",
        "4k1N1/2p4R/8/3p4/8/1QP5/3PK2b/5B2 w - - 0 1",
        "1n6/3r4/7p/8/8/1k3P2/8/1K6 b - - 0 1",
        "6b1/8/8/p1pp4/P1p2p2/2K4k/7r/8 b - - 0 1",
        "8/8/1p6/n7/2r2k2/3K4/8/q7 b - - 0 1",
        "r3k3/7p/1p3p2/7p/7P/2p5/1q6/6K1 b - - 0 1",
        "8/8/1p6/8/p7/1k6/4br2/1K6 b - - 0 1",
        "3R4/k7/B7/7p/Q4P1P/B7/P2P4/4K3 w - - 0 1",
        "6k1/5p1p/1p5Q/n3p1N1/8/P5P1/3P1K2/R1R5 w - - 0 1",
        "8/4p2p/2r2R1p/p7/4p2P/4k3/8/4K3 b - - 0 1",
        "8/4R3/8/2P5/k1K4p/8/3P2P1/5B2 w - - 0 1",
        "R7/8/8/8/3p4/5K1k/8/5N2 w - - 0 1",
        "8/8/6k1/4Q3/3PN1P1/K7/5P2/7R w - - 0 1",
        "5k1r/6pp/B3Q3/8/8/2p2N2/2P1Kp1n/2B4R w - - 0 1",
        "7k/8/2P5/6R1/8/1N2PP2/3K4/2R5 w - - 0 1",
        "8/2B5/1R1R4/7P/8/8/8/2k1K3 w - - 0 1",
        "8/2p5/p4pk1/4n3/5K2/8/8/7q b - - 0 1",
        "4k3/8/2p2p2/3r1b2/2p5/2p5/8/K7 b - - 0 1",
        "4k3/p2p1pb1/bpn5/6p1/P5P1/1P2KP2/2P1P2r/7R b - - 0 1",
        "1n6/1p2k2p/5p1p/p4b2/8/3q4/2r5/4K3 b - - 0 1",
        "3k4/1Q6/8/8/6R1/8/8/3K4 w - - 0 1",
        "1nb5/2pk4/2p1p1p1/5r2/8/8/2r5/K7 b - - 0 1",
        "4kr2/8/1p4Pp/8/4p3/8/6r1/3K4 b - - 0 1",
        "2k5/8/8/p2QB3/5P2/8/3PP2P/4KBNR w - - 0 1",
        "8/5p2/3k3p/4p3/r7/n6q/3b4/6K1 b - - 0 1",
        "4q3/pr1p1k2/1p5b/1P6/3p4/6n1/1P6/1N1K4 b - - 0 1",
        "4k3/2p4R/2p5/P4PN1/8/B7/P4K2/1R6 w - - 0 1",
        "2k5/8/2K5/R7/5P2/8/6N1/8 w - - 0 1",
        "rn6/2k5/p3pp2/p2n4/P1q5/8/1K6/6q1 b - - 0 1",
        "8/6r1/p6p/3p4/1k6/5p2/K7/4r3 b - - 0 1",
        "1N3b2/5p1r/3k1P2/p3p3/2P5/1P3Q2/1P1PKPP1/1NB5 w - - 0 1",
        "4B3/8/3K1k2/8/P7/8/8/4Q3 w - - 0 1",
        "1Qb1k3/3ppp2/2p3p1/8/8/1P1P2P1/R1P5/5K2 w - - 0 1",
        "8/q7/p6p/K1kr4/3p2p1/8/5r2/8 b - - 0 1",
        "8/8/1p6/P7/8/4P1k1/3p4/5K2 b - - 0 1",
        "2b5/1p1p1p2/4n2B/8/2P1k3/8/P1P2KPP/R2Q3R w - - 0 1",
        "Q7/8/8/1PN5/8/4K3/8/5k2 w - - 0 1",
        "3n4/8/8/5k1K/8/8/1r6/8 b - - 0 1",
        "1r6/8/K5k1/8/1p6/8/2b5/7r b - - 0 1",
        "7k/8/1P5P/8/4B3/4K2P/3R4/8 w - - 0 1",
        "1nb1k3/3p4/1p6/p3P3/3p1p1q/7P/6BK/2r5 b - - 0 1",
        "rn4q1/p1ppk3/1p6/P7/4b3/1Pp4r/2P1P3/R3K3 b - - 0 1",
        "1k6/8/1Kp5/2Qp4/8/1P5p/8/8 w - - 0 1",
        "8/8/3P4/1B3K1k/8/2N5/P2P4/4R3 w - - 0 1",
        "2b1kbn1/p2p2p1/8/4p3/4P3/6r1/4qP2/1K6 b - - 0 1",
        "4k3/8/3K4/p4R2/8/P1P5/2P5/6NR w - - 0 1",
        "7k/7p/5R1P/2P1p3/7R/N4P2/3K4/2B5 w - - 0 1",
        "4kb2/2q5/r2p1p2/P7/P7/8/3PPP2/RN2K3 b - - 0 1",
        "8/1k6/8/6b1/8/p7/7K/5q2 b - - 0 1"
    };

    public static int count() { return FENS.length; }

    public static String fen(int idx) { return FENS[((idx % FENS.length) + FENS.length) % FENS.length]; }

    /** Same puzzle for everyone on a given day. */
    public static int dayIndex(String yyyyMmDd) {
        long h = 0;
        for (int i = 0; i < yyyyMmDd.length(); i++) h = (h * 31 + yyyyMmDd.charAt(i)) & 0xFFFFFFFFL;
        return (int) (h % FENS.length);
    }

    /** True when {@code m} played in {@code s} checkmates. */
    public static boolean mates(NecpraChessEngine.State s, NecpraChessEngine.Move m) {
        NecpraChessEngine.State n = NecpraChessEngine.make(s, m);
        return NecpraChessEngine.inCheck(n) && NecpraChessEngine.legal(n).isEmpty();
    }
}
