# Store pages

Text and answers to paste into App Store Connect and the Play Console. Pictures are in this
folder. Check each answer yourself: both stores hold the account's owner to them.

Version 1 has no public tables, so nothing here mentions them. The update that adds them must bring back
their description, the report rows below, and how reviewers find Report and Block: see this file at
commit `3aefea1`.

## Name

**BridgeSeat**, in both stores and under the icon: `storeName` and `name` in `app-settings.json`. The name
is only yours once each store accepts it. Its availability and trademarks haven’t been checked.

## App Store

- **Subtitle** (30): Play solo or with friends
- **Promotional text** (170): Deal a hand against the computer, even offline, or send a link and play with friends.
- **Keywords** (100): cards,contract,bidding,sayc,2/1,double dummy,trick,partner,duplicate,notrump,learn,offline
- **Category**: Games, Card. **Price**: free.
- **Support address**: `https://bridgeseat.com/terms`, which shows the contact email.
- **Support and privacy email**: `support@bridgeseat.com`
- **Privacy address**: `https://bridgeseat.com/privacy`

## Google Play

- **Short description** (80): Play bridge against the computer or with friends. No account needed.
- **Category**: Game, Card. **Contains ads**: yes. **Price**: free.
- **Privacy address**: as above.

## Description, for both

Play contract bridge against the computer or invite friends.
You don’t need an account.

PLAY SOLO, EVEN OFFLINE
Play with a computer partner and two computer opponents, even without an internet connection.

LEARN AS YOU PLAY
Learning mode explains your partner’s and opponents’ bids. Preview what your own bid means
before you make it, and follow the card count during play.

REVIEW A HAND
See all four hands and which contracts make with best play. Go back to a play that lost a trick
and try it again.

PLAY WITH FRIENDS
Start a table and send the link. Friends can join from the app or a browser, and the computer
fills any empty seats.

Choose SAYC or 2/1 Game Force for bidding. Pick from four colour themes, each with light and dark mode.
It’s free to play. An ad may appear with the result after a hand, never during play.

## Pictures

| Store | Folder | Size |
| --- | --- | --- |
| App Store, iPhone 6.9″ | `screenshots/iphone` | 1320 × 2868 |
| App Store, iPhone 6.3″ (required) | `screenshots/iphone-6.3`, scaled from the above | 1206 × 2622 |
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
- **Players interact or see what others wrote:** only people with a private link can play together, and
  names are the only text they see. There is no chat, no pictures and no location sharing.

On Play, choose an audience of 13 and over. Including children brings extra rules for ads.

## What data is collected

| Data | Who and why | App Store label | Play category |
| --- | --- | --- | --- |
| Random player ID | Us: keeping your seat | User ID | User IDs |
| Name typed by the player | Us: shown at the table | Name, or Other user content | Name |
| Cards and scores at shared tables | Us: the game | Gameplay content | Other actions |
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
> With others: open Tables, then Start a table, and send the link to a second device. The computer
> takes the empty seats. Tables are private: only people with the link can join, and there is no
> way to find or meet strangers.
>
> There is no chat. The only text that other people see is a player’s name.
>
> An ad may appear with the result after a hand, never during play. Ads are requested as
> non-personalised. The SDK still processes the data disclosed in the privacy policy.
