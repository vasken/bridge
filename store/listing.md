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
- **Promotional text** (170): Play bridge with friends or practise against the computer. Solo play works offline, and you don’t need an account.
- **Keywords** (100): bridge,cards,contract,bidding,sayc,2/1,double dummy,trick,partner,duplicate,notrump,learn
- **Category**: Games, Card. **Price**: free.
- **Support address**: `https://bridgeseat.com/terms`, which shows the contact email.
- **Support and privacy email**: `support@bridgeseat.com`
- **Privacy address**: `https://bridgeseat.com/privacy`

## Google Play

- **Short description** (80): Play bridge against the computer or with friends. No account needed.
- **Category**: Game, Card. **Contains ads**: yes. **Price**: free.
- **Privacy address**: as above.

## Description, for both

Play contract bridge with a computer partner and opponents, or invite friends to your table. There’s no account to set up, and you can play solo without an internet connection.

Turn on learning mode to see what everyone’s bids mean, including what your own bid would tell your partner before you make it. During play, the card count helps you keep track of what’s still out.

After a hand, look through all four hands and see what each side could make with best play. You can also go back to a play that cost a trick and try a different card.

To play with friends, start a private table and send them the link. They can join in the app or a browser. You don’t need four people; the computer fills any empty seats.

Choose SAYC or 2/1 Game Force, and a table colour you like. There are four themes, each with light and dark mode.

BridgeSeat is free. You may see an ad with the result after a hand, but never during play.

## Pictures

| Store | Folder | Size |
| --- | --- | --- |
| App Store, iPhone 6.9″ | `screenshots/iphone` | 1320 × 2868 |
| App Store, iPhone 6.3″ (required) | `screenshots/iphone-6.3`, scaled from the above | 1206 × 2622 |
| App Store, iPad 13″ | `screenshots/ipad` | 2048 × 2732 |
| App Store, page header | `header-appstore-3840x1646.png` | 3840 × 1646 |
| App Store, search results | `search-appstore-3840x2560.png` | 3840 × 2560 |
| Play, phone | `screenshots/android-phone` | 1080 × 2160 |
| Play, tablet | `screenshots/android-tablet` | 2560 × 1600 |
| Play, icon | `icon-play-512.png` | 512 × 512 |
| Play, banner | `feature-play-1024x500.png` | 1024 × 500 |

The people in them are made up, and the pictures leave out the ad. `scripts/app-art.sh` makes the icon and the
splash screens from `art/`, generated with Codex; the banner is `art/banner.png` with a title. The App Store
header and search pictures are also by Codex. Each shows the word “Bridge” and four aces inside Apple’s safe area.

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

> No account or sign-in is required.
>
> Solo play works in airplane mode. Bidding and card play run on the device. Close and reopen the app to resume an unfinished hand.
>
> To test multiplayer, open Tables, select Start a table, and open the invitation link on a second device. The computer plays any empty seats. All tables are private and require an invitation link to join. There are no public tables or ways to find strangers.
>
> Players can choose a name that others at the table can see. There is no chat.
>
> An ad may appear with the result after a hand. Ads never appear during play. We request non-personalised ads; the ad SDK still processes data as described in the privacy policy.
