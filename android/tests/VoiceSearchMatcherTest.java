// SPDX-License-Identifier: GPL-2.0-or-later
package org.telegram.ui;

import java.util.ArrayList;

/** Run with a stock JDK, no Android framework or chat data needed. */
public final class VoiceSearchMatcherTest {
    private static int checks;

    private static void check(boolean condition) {
        if (!condition) throw new AssertionError("Check " + (checks + 1));
        checks++;
    }

    public static void main(String[] args) {
        String first = "Meet Friday, at noon. Friday?";
        int[] firstTimes = {
            0, 4, 110, 340,   5, 11, 805, 1200,     13, 15, 1299, 1550,
            16, 20, 1650, 2015,   22, 28, 2400, 2880
        };
        VoiceSearchMatcher friday = new VoiceSearchMatcher("friDAY");
        ArrayList<VoiceSearchMatcher.Hit> hits = friday.find(first, firstTimes, 30);
        check(hits.size() == 2);
        check(hits.get(0).ms == 805 && hits.get(1).ms == 2400);
        check(hits.get(1).from == 22 && hits.get(1).to == 28);
        check(friday.find(first, firstTimes, 1).size() == 1);
        check(friday.find(first, firstTimes, 0).isEmpty());
        check(new VoiceSearchMatcher("friday AT NOON").find(first, firstTimes, 5).get(0).ms == 805);
        check(new VoiceSearchMatcher("friday noon").find(first, firstTimes, 5).isEmpty());
        check(new VoiceSearchMatcher("rid").find(first, firstTimes, 5).get(0).ms == 805);
        check(new VoiceSearchMatcher("...?!").empty());
        check(new VoiceSearchMatcher("").empty());
        check(new VoiceSearchMatcher("еще").find("👍 Ещё", new int[]{3, 6, 455, 610}, 5).get(0).ms == 455);
        check(new VoiceSearchMatcher("деньги").find("Где ДЕНЬГИ?", new int[]{0, 3, 0, 300, 4, 10, 784, 900}, 2).get(0).ms == 784);
        check(friday.find("Friday", new int[]{0, 6, 0, 490}, 2).get(0).ms == 0);
        check(friday.find(null, firstTimes, 30).isEmpty());
        check(friday.find(first, null, 30).isEmpty());
        check(friday.find(first, new int[]{5, 11, 900}, 30).isEmpty());
        check(friday.find(first, new int[]{5, 11, -1, 900}, 30).isEmpty());
        check(friday.find(first, new int[]{5, 11, 401, 400}, 30).isEmpty());
        check(friday.find(first, new int[]{5, 11, 300, 400, 10, 12, 800, 900}, 30).isEmpty());
        check(friday.find(first, new int[]{5, 11, 300, 400, 22, 27, 150, 490}, 30).isEmpty());
        check(friday.find(first, new int[]{5, 30, 200, 300}, 30).isEmpty());
        check(friday.find(first, new int[]{15, 20, 800, 900}, 30).isEmpty());
        System.out.println("VoiceSearchMatcher: " + checks + " checks passed");
    }
}
