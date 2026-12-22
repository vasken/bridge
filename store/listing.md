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
- **Support address**: `https://<domain>/terms`, which shows the contact email.
- **Privacy address**: `https://<domain>/privacy`

## Google Play

- **Short description** (80): Play bridge against the computer, with friends, or at a public table.
- **Category**: Game, Card. **Contains ads**: yes. **Price**: free.
- **Privacy address**: as above.

## Description, for both

Play contract bridge your way: against the computer, with friends, or at a public table.

PLAY SOLO, EVEN OFFLINE
Your partner and opponents run on your phone, so you can play without a connection.

LEARN AS YOU PLAY
Turn on learning mode to see what each bid says about a hand, before you make it and after
others do.

SEE WHAT YOU COULD HAVE MADE
After each hand, look at all four hands, what could be made double dummy, and the cards that
cost tricks. Go back to any of them and try again.

PLAY WITH FRIENDS
Start a table and send the link. Friends can join from the app or a browser, and the computer
fills empty seats.

FIND A TABLE
Join a public table, or open your own.

Choose SAYC or 2/1, four color themes, and light or dark. No account needed. Free, with one ad
when a hand is over and none while you play.

## Pictures

| Store | Folder | Size |
| --- | --- | --- |
| App Store, iPhone 6.9″ | `screenshots/iphone` | 1320 × 2868 |
| App Store, iPad 13″ | `screenshots/ipad` | 2048 × 2732 |
| Play, phone | `screenshots/android-phone` | 1080 × 2160 |
| Play, tablet | `screenshots/android-tablet` | 2560 × 1600 |
| Play, icon | `icon-play-512.png` | 512 × 512 |
| Play, banner | `feature-play-1024x500.png` | 1024 × 500 |

The people in them are made up.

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
- Everything is sent encrypted. People can ask for deletion by email.
- **Advertising ID** (Play): no. The build removes the permission.
- **Tracking** (App Store): the app asks for general ads only and never for the advertising
  identifier, so the intended answer is no. Google leaves this answer to you: compare it with
  Apple’s definition and Google’s
  [iOS](https://developers.google.com/admob/ios/privacy/data-disclosure) and
  [Android](https://developers.google.com/admob/android/privacy/play-data-disclosure) pages. If you
  decide it is yes, Apple also wants the tracking prompt, which the app doesn’t have.

## Notes for the reviewer

> No sign-in is needed.
>
> Solo: the app opens on a new hand. It works in flight mode, because the bidding and card play
> run on the device.
>
> With others: open Tables, then Play now. If nobody is waiting, a table opens and the computer
> takes the empty seats. Friends only makes a private table with a link to share.
>
> There is no chat. The only text that other people see is a player’s name, which is filtered.
> To report or block someone, open Players at a public table and choose Report or Block beside
> their name. Three separate reports keep a player out of public tables until we have reviewed
> them, and we get every report by email. Players accept the terms before their first public
> table.
>
> One banner ad appears when a hand is over, never during a hand. We don’t track users.
