// Rules the bidding engine lacks: natural strong two-bids, which it has a name for but does
// not know how to bid, and what to do opposite a wide notrump range. Its rule language is described in docs/LANGUAGE.md of
// https://github.com/bridge-craftwork/rusty-bidding-bot at the version in vendor/rbb-wasm.

/** What to tell the engine, besides these rules, to have one side play them. */
export const strongTwosSwitches = (ntFloor: number) => [
  "bidding_conventions/strong_twos=true",
  "opening.2d=strong",
  "opening.2h=strong",
  "opening.2s=strong",
  "two_level.two_clubs.meaning=natural",
  // Without the artificial 2♣, a hand too strong for one of a suit is for the rules below.
  "general.forcing_opening_2c=false",
  `notrump.two_nt.range_min=${ntFloor}`,
  // The most the engine takes. No upper limit is meant.
  "notrump.two_nt.range_max=30",
];

const OPENING = `
module strong-twos "Natural strong two-bids"
  kind   system
  convention  bidding_conventions/strong_twos
  needs  base
  needs  strong-openings
  skill  bidding_conventions/weak_2s
  param  nt_floor = notrump.two_nt.range_min default 20
  param  jacoby = bidding_conventions/jacoby_transfers default true
  param  rkcb = bidding_conventions/roman_keycard default false

# Not the standard meanings, so neither side's rules for weak twos or the artificial 2C apply.
opening 2C = strong_two
opening 2D = strong_two
opening 2H = strong_two
opening 2S = strong_two

# Too strong for one of a suit, or eight tricks with a good suit (a loser more in a major).
define st_power = hcp>=22 | (hcp>=19, hcp+length_points>=23)
define st_major(x) = x>=6, quality(x)>=good, hcp>=16, losers<=5
define st_minor(x) = x>=6, quality(x)>=good, hcp>=16, losers<=4

when opening
  2S  "Strong two: long spades, about eight tricks or 22+"
      shows !balanced, S>=5, S>=H, S>=D, S>=C, hcp>=16, st_power | st_major(S)
      sets  forcing=round
      priority 5
  2H  "Strong two: long hearts, about eight tricks or 22+"
      shows !balanced, H>=5, H>S, H>=D, H>=C, hcp>=16, st_power | st_major(H)
      sets  forcing=round
      priority 5
  2D  "Strong two: long diamonds, about eight tricks or 22+"
      shows !balanced, D>=5, D>S, D>H, D>=C, hcp>=16, st_power | st_minor(D)
      sets  forcing=round
      priority 5
  2C  "Strong two: long clubs, about eight tricks or 22+"
      shows !balanced, C>=5, C>S, C>H, C>D, hcp>=16, st_power | st_minor(C)
      sets  forcing=round
      priority 5
  # 4-4-4-1 has no long suit: the cheapest. Partner still reads five.
  2C  "Strong two: 22+"   shows shape 4-4-4-1, C=4, hcp>=22   sets forcing=round   priority 4
  2D  "Strong two: 22+"   shows shape 4-4-4-1, D=4, C<=1, hcp>=22   sets forcing=round   priority 4
  2N  "{nt_floor}+ HCP, balanced"   shows balanced, hcp>=nt_floor   priority 5
`;

const REPLIES = `
after 2x:strong_two (P) | 2x:strong_two (X)
  3x  "Raise: three or more {x}, 5+"
      shows x>=3, hcp>=5
      sets  trump=x, forcing=game
      priority 3
  cheapest(S) "Natural: five or more spades, 7+"
      shows S>=5, S>=H, S>=D, S>=C, hcp>=7
      when  x is not S
      sets  forcing=game
      priority 2
  cheapest(H) "Natural: five or more hearts, 7+"
      shows H>=5, H>S, H>=D, H>=C, hcp>=7
      when  x is not H
      sets  forcing=game
      priority 2
  cheapest(D) "Natural: five or more diamonds, 7+"
      shows D>=5, D>S, D>H, D>=C, hcp>=7
      when  x is not D
      sets  forcing=game
      priority 2
  cheapest(C) "Natural: five or more clubs, 7+"
      shows C>=5, C>S, C>H, C>D, hcp>=7
      when  x is not C
      sets  forcing=game
      priority 2
  3N  "No fit and no long suit, 7+"
      shows x<=2, hcp>=7
      priority 1
  2N  "Weak: 0-6, or 0-4 with a fit"
      alert  artificial
      shows hcp<=6
      sets  forcing=round
`;

const OPENER = `
after 2x:strong_two (P) 2N (P) | 2x:strong_two (X) 2N (P)
  4x  "Game in hand: six or more {x}"
      shows x>=6, losers<=3
      when  x is H | x is S
      priority 3
  5x  "Game in hand: six or more {x}"
      shows x>=6, losers<=2
      when  x is C | x is D
      priority 3
  3x  "Six or more {x}, no more than eight tricks: partner may pass"
      shows x>=6
      sets  forcing=none
      priority 2
  cheapest(H) "A second suit: four or more hearts"
      shows H>=4   when x is not H   sets forcing=round   priority 1
  cheapest(S) "A second suit: four or more spades"
      shows S>=4   when x is not S   sets forcing=round   priority 1
  cheapest(D) "A second suit: four or more diamonds"
      shows D>=4   when x is not D   sets forcing=round
  cheapest(C) "A second suit: four or more clubs"
      shows C>=4   when x is not C   sets forcing=round

after 2x:strong_two (P) 2N (P) 3x (P) | 2x:strong_two (X) 2N (P) 3x (P)
  4x  "Enough for game"   shows hcp>=4   when x is H | x is S   priority 3
  3N  "Enough for game"   shows hcp>=5   when x is C | x is D   priority 3
  P   "Not enough for game"   priority 2

after 2x:strong_two (P) 2N (P) 3y (P) | 2x:strong_two (X) 2N (P) 3y (P) when y is not x, y is not N
  4y  "Game in the fit: four or more {y}"   shows y>=4   when y is H | y is S   priority 4
  4x  "Game: three or more {x}, 3+"   shows x>=3, hcp>=3   when x is H | x is S   priority 3
  cheapest(x) "Back to the first suit"   shows x>=2   priority 2
  4y  "Four or more {y}"   shows y>=4   when y is C | y is D   priority 1
  3N  "No fit, 4+"   shows hcp>=4, x<=1, y<=3   priority 2
  cheapest(x) "Back to the first suit"

# Partner has gone back to the first suit.
after 2x:strong_two (P) 2N (P) 3y (P) 3x (P) | 2x:strong_two (X) 2N (P) 3y (P) 3x (P) when y is not x, y is not N
  4x  "Game in hand"   shows losers<=4   when x is H | x is S   priority 3
  5x  "Game in hand"   shows losers<=2   when x is C | x is D   priority 3
  3N  "Game: 23+"   shows hcp>=23   priority 2
  P   "Not enough for game"   priority 1
after 2x:strong_two (P) 2N (P) 3y (P) 4x (P) | 2x:strong_two (X) 2N (P) 3y (P) 4x (P) when y is not x, y is not N
  5x  "Game in hand"   shows losers<=3   when x is C | x is D   priority 3
  P   "Nothing to add"   priority 1

after 2x:strong_two (P) 2N (P) 3y (P) 4y (P) | 2x:strong_two (X) 2N (P) 3y (P) 4y (P) when y is C | y is D, y is not x
  5y  "Game in the fit: 21+"   shows hcp>=21   sets trump=y   priority 3
  P   "Not enough for game"   shows hcp<=20   priority 1

# Partner has shown a suit and enough for game.
after 2x:strong_two (P) 2y (P) | 2x:strong_two (P) 3y (P) when y is not x, y is not N
  cheapest(y) "Support: three or more {y}"   shows y>=3   sets trump=y   priority 3
  cheapest(x) "Six or more {x}"   shows x>=6   priority 2
  cheapest(S) "Four or more spades"   shows S>=4   when x is not S, y is not S   priority 1
  cheapest(H) "Four or more hearts"   shows H>=4   when x is not H, y is not H   priority 1
  cheapest(D) "Four or more diamonds"   shows D>=4   when x is not D, y is not D
  cheapest(C) "Four or more clubs"   shows C>=4   when x is not C, y is not C
  cheapest(N) "Nothing more to show"   priority -1

# The raise may be on five points, so only an exceptional hand looks past game alone.
after 2x:strong_two (P) 3x (P) | 2x:strong_two (X) 3x (P)
  4x  "Game: at least four losers"   shows losers>=4   when x is H | x is S   priority 6
  3N  "At least four losers"   shows losers>=4   when x is C | x is D   sets forcing=game   priority 6
after 2x:strong_two (P) 3x (P) 4x (P) when x is H | x is S
  4N  "Slam try, 11+: how many aces?"
      shows hcp>=11   when !rkcb   sets trump=x, ask=aces   artificial   priority 6
  4N  "Slam try, 11+: how many keycards?"
      shows hcp>=11   when rkcb   sets trump=x, ask=keycards(x)   artificial   priority 6
  P   "Game is enough"   shows hcp<=10   priority 5
after 2x:strong_two (P) 3x (P) 3N (P) when x is C | x is D
  5x  "Four or more {x}, and a singleton or void"
      shows x>=4, shortest<=1   priority 6
  6x  "Slam: 13+"   shows hcp>=13, x>=4   priority 7
  P   "Game is enough"   priority 5

# Opposite a balanced seven or more.
after 2x:strong_two (P) 3N (P) | 2x:strong_two (X) 3N (P)
  4x  "Six or more {x}"   shows x>=6   when x is H | x is S   priority 1
  P   "Happy with 3NT"
`;

const OVER_TWO_NOTRUMP = `
after 2N (P)
  P   "Too weak for game: 0-4, no long suit"   shows hcp<=4, longest<=5   priority 1
after 2N (P) when !jacoby
  3S  "Five or more spades, game forcing"
      shows S>=5, S>=H, hcp>=5   sets forcing=game   priority 2
  3H  "Five or more hearts, game forcing"
      shows H>=5, H>S, hcp>=5   sets forcing=game   priority 2
after 2N (P) 3M (P) when !jacoby
  4M  "Three or more {M}"   shows M>=3   sets trump=M   priority 6
  3N  "Two {M}"   shows M<=2   priority 6

# 2NT has no upper limit, and partner's 3NT counted on the least of it.
after 2N (P) 3N (P)
  6N  "Slam: 28+"   shows hcp>=28, balanced   priority 6
  4N  "25-27 balanced, invites 6NT"   shows hcp=25..27, balanced   sets ask=quant   priority 6
`;

const INTERFERENCE = `
after 2x:strong_two (2y) | 2x:strong_two (3y) when y is not N
  cheapest(x) "Raise: three or more {x}, 4+"   shows x>=3, hcp>=4   sets trump=x   priority 2
  X   "Penalty: four or more {y}, 5+"   shows y>=4, hcp>=5   priority 1
  P   "Weak, or nothing to show"

# Partner's double is for penalties.
after 2x:strong_two (2y) X (P) | 2x:strong_two (3y) X (P) when y is not N
  P   "Happy to defend"   priority 6

after 2x:strong_two (2y) 3x (P) | 2x:strong_two (3y) 3x (P) when x is H | x is S, y is not N
  4x  "Game: at most four losers"   shows losers<=4   priority 6
  P   "Not enough for game"   priority 5
after 2x:strong_two (2y) 3x (3z) | 2x:strong_two (2y) 3x (4z) | 2x:strong_two (3y) 3x (3z) | 2x:strong_two (3y) 3x (4z) when x is H | x is S, y is not N
  4x  "Game: at most four losers"   shows losers<=4   priority 6

after 2x:strong_two (P) 2N (3y) when y is not N
  cheapest(x) "Six or more {x}"   shows x>=6, losers<=4   priority 2
  X   "Takeout: 20+, short in {y}"   shows hcp>=20, y<=2   priority 1
  P   "Nothing more to show"

after 2x:strong_two (2y) P (P) | 2x:strong_two (3y) P (P) when y is not N
  cheapest(x) "Six or more {x}"   shows x>=6   priority 1
  X   "Takeout: strong, no sixth {x}"   shows x<=5
`;

const WIDE_NOTRUMP = `
module wide-notrump "Opposite a notrump range of four points or more"
  kind   system
  needs  notrump-base
  skill  bidding_conventions/stayman

# Many hands are both enough for game and near a slam, and the usual rules want one or the other.
# These only bid what would otherwise be passed.
define wide = partner.hcp.max >= partner.hcp.min + 3

after 1N (P) 2C (P) 2y (P) when wide
  4y  "Game in the fit"   shows y>=4, hcp>=25-partner.hcp.min   when y is H | y is S   priority -20
  3N  "Game, no fit"   shows hcp>=25-partner.hcp.min   priority -21
  2N  "Invitational, no fit"   shows hcp>=25-partner.hcp.max   priority -22
after 2N (P) 3C (P) 3y (P) when wide
  4y  "Game in the fit"   shows y>=4   when y is H | y is S   priority -20
  3N  "Game, no fit"   priority -21
`;

/** Always read, as the opponents need it though they do not play strong twos themselves. */
const DEFENCE = `
module vs-strong-twos "Over their natural strong two-bids"
  kind   defence
  needs  base
  skill  competitive_bidding/defense_vs_preempts

after (2x:strong_two)
  cheapest(S) "Natural: a good six-card spade suit"
      shows S>=6, quality(S)>=good, hcp=8..15   when x is not S
  cheapest(H) "Natural: a good six-card heart suit"
      shows H>=6, quality(H)>=good, hcp=8..15   when x is not H
  cheapest(D) "Natural: a good six-card diamond suit"
      shows D>=6, quality(D)>=good, hcp=8..15   when x is not D
  cheapest(C) "Natural: a good six-card club suit"
      shows C>=6, quality(C)>=good, hcp=8..15   when x is not C
  P   "Nothing to say over a strong hand"   priority -1
`;

/** By file name, to add to the engine's own rules. */
export const EXTRA_RULES: Record<string, string> = {
  "rules/base/strong-twos.bid": OPENING + REPLIES + OPENER + OVER_TWO_NOTRUMP + INTERFERENCE,
  "rules/competitive/vs-strong-twos.bid": DEFENCE,
  "rules/notrump/wide-notrump.bid": WIDE_NOTRUMP,
};
