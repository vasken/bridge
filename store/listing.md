# Store pages

Text and answers to paste into App Store Connect and the Play Console. Pictures are in this
folder. Check each answer yourself: both stores hold the account's owner to them.

## Name

“Bridge” alone is probably taken, and a name is only yours once the store accepts it. Ideas,
none of them checked for availability or trademarks: “Bridge: Play and Learn”, “Kitchen Table
Bridge”, “Linen Bridge”. At most 30 characters. The phone’s home screen shows `name` from
`app-settings.json`, which can stay “Bridge”.

## App Store

- **Subtitle** (30): Play solo or with friends
- **Promotional text** (170): Deal a hand against the computer, even offline, or send a link and play with friends.
- **Keywords** (100): cards,contract,bidding,sayc,2/1,double dummy,trick,partner,duplicate,notrump,learn,offline
- **Category**: Games, Card. **Price**: free.
- **Support address**: `https://bridgeseat.com/terms`, which shows the contact email.
- **Support and privacy email**: `support@bridgeseat.com`
- **Privacy address**: `https://bridgeseat.com/privacy`

## Google Play

- **Short description** (80): Play bridge against the computer, with friends, or at a public table.
- **Category**: Game, Card. **Contains ads**: yes. **Price**: free.
- **Privacy address**: as above.

## Description, for both

Play contract bridge against the computer, with friends, or at a public table. No account needed.

PLAY SOLO, EVEN OFFLINE
Play with a computer partner and two computer opponents. Solo games work offline.

LEARN AS YOU PLAY
Learning mode explains your partner’s and opponents’ bids. Preview what your own bid means
before you make it, and follow the card count during play.

REVIEW A HAND
See all four hands and the contracts that make with best play. Review plays that lost a trick,
then return to the table to try them again.

PLAY WITH FRIENDS
Start a table and send the link. Friends can join from the app or a browser, and the computer
plays the empty seats.

FIND A TABLE
Join a public table, or open your own.

Choose SAYC or 2/1 Game Force for bidding, with four colour themes and light or dark mode.
Free to play. An ad may appear with the result after a hand; there are no ads during play.

## Pictures

| Store | Folder | Size |
| --- | --- | --- |
| App Store, iPhone 6.9″ | `screenshots/iphone` | 1320 × 2868 |
| App Store, iPad 13″ | `screenshots/ipad` | 2048 × 2732 |
| Play, phone | `screenshots/android-phone` | 1080 × 2160 |
| Play, tablet | `screenshots/android-tablet` | 2560 × 1600 |
| Play, icon | `icon-play-512.png` | 512 × 512 |
| Play, banner | `feature-play-1024x500.png` | 1024 × 500 |

The people in them are made up, and the pictures leave out the ad. `scripts/app-art.sh` makes the icon and the
splash screens from `art/`, generated with Codex; the banner is `art/banner.png` with a title.

## Age rating

Both questionnaires. Answer no to everything about violence, sex, drugs, horror and gambling:
no money, chips or bets are involved. Answer yes to:

- **Advertising.**
- **Players interact or see what others wrote:** names are the only text, they are filtered,
  and players can report and block. There is no chat, no pictures and no location sharing.

On Play, choose an audience of 13 and over. Including children brings extra rules for ads.

## What data is collected

| Data | Who and why | App Store label | Play category |
| --- | --- | --- | --- |
| Random player ID | Us: seats, reports, blocks | User ID | User IDs |
| Name typed by the player | Us: shown at the table | Name, or Other user content | Name |
| Cards and scores at shared tables | Us: the game | Gameplay content | Other actions |
| Reports | Us: safety | Other user content | Other user-generated content |
| IP address, rough location | Google: ads, fraud | Coarse location | Approximate location |
| Device ID bound to our apps | Google: ads, analytics | Device ID | Device or other IDs |
| Taps and ads seen | Google: ads, analytics | Product interaction, Advertising data | App interactions |
| Crashes and speed | Google: ads, analytics | Crash data, Performance data | Crash logs, Diagnostics |

- Our data is linked to the player ID. Google’s rows are “shared” on Play.
- Data sent to the live service is encrypted in transit. People can request deletion by email.
- **Advertising ID** (Play): no. The build removes the permission.
- **Tracking** (App Store): verify this against the final SDK configuration and Apple’s definition.
  Non-personalised ads still involve data collection; the absence of an advertising-ID permission
  does not settle this answer. Review Google’s
  [iOS](https://developers.google.com/admob/ios/privacy/data-disclosure) and
  [Android](https://developers.google.com/admob/android/privacy/play-data-disclosure) pages. If you
  decide it is yes, Apple also wants the tracking prompt, which the app doesn’t have.

## Notes for the reviewer

> No sign-in is needed.
>
> Solo play works in flight mode. Bidding and card play run on the device. An unfinished
> solo hand can resume when the app is reopened.
>
> With others: open Tables, then Play now. If nobody is waiting, a table opens and the computer
> takes the empty seats. Friends only makes a private table with a link to share.
>
> There is no chat. The only text that other people see is a player’s name, which is filtered.
> To report or block someone, open Players at a public table and choose Report or Block beside
> their name. Three qualifying reports within a week can temporarily restrict access to public
> tables pending review. Reports are stored; email delivery requires the reporting service to
> be configured. Blocks apply to future public-table joins using saved player IDs, for up to
> 180 days. Players accept the terms before their first public table and after material updates.
>
> An ad may appear with the result after a hand, never during play. Ads are requested as
> non-personalised. The SDK still processes the data disclosed in the privacy policy.
