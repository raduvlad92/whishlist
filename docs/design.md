# Design

How Wishlist looks and behaves, and why. Read this before adding a screen. The [PRD](PRD.md) says what the product has to do.

## The idea

A wishlist is about presents, so it looks like one. Each list is a wrapped gift: paper, a ribbon and a tag that says who it is for. The tag holds the title and the greeting, and everything below it is calm paper with dark text.

One rule keeps this from becoming decoration: **around an idea, wrapping means that somebody has it.** An idea that is still available is an open card. As soon as a guest chooses it, the card gets wrapped in front of them. That is the only animation of its kind, and it stands still for people who asked their device for less motion. What others have chosen is a small parcel. A contribution has a ribbon that grows with every pledge. Its card gets wrapped for those who pledged, and for everyone else once nothing is missing. The row of squares on the tag fills with parcels in the same way.

The organiser's screens never show a parcel around an idea, whatever happened. The one exception is the page **What was chosen**, which warns first, on every visit. Everywhere else, a cover of paper stands for the whole list.

## Pictures

- **An idea shows its picture beside its name,** and never cut off, because people should recognise the thing in a shop. It looks like a photo that lies on the card. Nothing is behind it, since most shops photograph on white.
- **On a phone it lies on the right,** no larger than it has to be, so that a guest sees a whole gift at a time and not just its picture. With more room, pictures have a column of their own on the left. An idea without one shows the sign of its type there, so that all names stay in line.
- **A press enlarges it in its place,** and a second one makes it small again. Small pictures are enough to recognise something, but not to read what is printed on a box. It needs no dialog.
- **A card keeps its shape when it gets wrapped.** The picture stays where it was, and only the paper comes on top. What others have is a parcel without a picture.
- **Two cards side by side leave no holes.** An idea with three or more options is as high as two others, and takes the place of two.
- **In the organiser's lists it is a small square in front of the name,** also where ideas are ticked for a link and on the page of that link. As soon as one idea has a picture, the others get the sign of their type, so that the names line up.
- **A private idea shows it small, beside its name.** On a narrow phone the price moves below the name, so that the name never breaks into single letters.
- **An organiser's own cover is a photo on the tag,** above the title. The paper, the ribbon and the look stay, and the photo takes nothing away from the title. In the organiser's own lists, it stands in place of the gift.
- Its place is there before it has loaded, so nothing jumps. If it never comes, the card closes up as if there were none.

## Outside the app

- **The icon** is the bow alone, because paper and ribbon turn to noise in a browser tab.
- **Chats show a wrapped gift beside every link,** always the same one in the calm theme, with the name of the app on its tag. What matters is in the middle, because some apps cut it to a square. It has no other words, so it fits every language.

Both are drawn in [assets](../assets). `node scripts/drawPictures.mjs` turns them into the PNG files that chats and phones need.

## Themes

An organiser chooses one per list, and it covers everything a guest sees.

| Theme | Paper | Ribbon |
| --- | --- | --- |
| Calm | Green with leaves | Pink |
| Warm | Raspberry with flowers | Gold |
| Bright | Yellow with shapes | Violet |

On a phone, the bar of the browser takes the colour of what is right below it: the paper on a guest's page, and the background everywhere else ([web/ui/dress.ts](../web/ui/dress.ts)).

All colours are names in [web/styles.css](../web/styles.css), and components only use the names. `tests/unit/themes.test.ts` checks that every text can be read in every theme, so a new colour belongs in all three blocks. The typeface is Gabarito, served from our own address.

## What every screen has to do

**For guests**

1. The next step is one press away. The price stands on the left and the button on the right, so a long list can be read down its two edges.
2. The button says what the guest takes on: "I'll get this", "I'll arrange this", "I'll choose something", "I'll chip in".
3. Say what others learn, before anyone has to ask. Others see that a gift is taken, but never by whom. The organiser isn't told, but can look up what was chosen.
4. Nothing jumps. Where an idea belongs is decided when the page opens. A gift that is taken later stays where it is and says so.
5. Your own gifts come first when you return.
6. A gift belongs to one browser, so its card says what to do before leaving that browser, and offers a private link. It never insists.
7. Tools appear when they help. Searching starts at nine ideas, and a price limit has to leave at least three. They must not push the first gift off the screen, so on a phone with prices the search is a button beside the heading until it is pressed. Sorting says so in a word wherever the prices leave room for one. There is nothing to hide what is taken, because that is at the end of the page anyway.
8. Leaving a name for the organiser is a quiet offer on a gift that is already chosen, never a question on the way there. It says who will see it before anything is typed.
9. If the organiser cancels something, it stays where it was and says so until the guest has pressed **Got it**.
10. Reporting a problem is the last thing on the page and opens in place. It says that nobody keeps who sent it.

**For organisers**

1. **Every form works with nothing but its first field.** A new idea needs a name, and sharing needs one press. Everything else is decided already, and each decision is a closed row (`Fold`) that says in a few words what it is: "All 4 ideas", "New ones show up by themselves." Nobody has to open a row to find out what will happen.
2. A new link for gift givers follows the list: new ideas show up on it by themselves. A link for the person the list is for doesn't, because an idea may be a surprise. Links from before this was possible don't either, until somebody switches it on. Where no link shows a new idea, the list says so and offers to show it with one press. It asks once per visit and does not insist.
3. Who can see an idea is part of its form, with a switch for each link, so nothing is asked after **Save**. New options and shops appear wherever the idea does. What was left out of a link stays left out, and the switch says that only a part is shown.
4. If a change makes it a different gift, the form says above **Save** what people who have it already are going to see. It depends on the links only, so it says the same whether or not there is anybody.
5. The preview uses the same components as the real page. On a wide screen it is beside the form, and on a phone behind a row. It always looks as if nobody had chosen anything, and says so.
6. Save is always in reach at the bottom of the screen, and whatever went wrong is said right above it.
7. What was typed survives leaving the page. Cancel means that it is no longer wanted.
8. What is rarely needed stands below the links on a wide screen, and after the ideas on a phone. If the day has passed, closing the list and looking at what was chosen move up to the message that says so.
9. Never hint at a reservation. Warnings use the same words whether or not a gift was chosen, and the way to **What was chosen** always looks the same.
10. What belongs to no list, such as the button for the browser, downloading all data or deleting the account, is on **Your account**. The way there is at the bottom of every page, beside the language.
11. Cancelling what a guest took on says what to do first and what the guest will see. The app never does it by itself.
12. If we stop a link after a report, its page says so in place of the address, and what that means for gifts and other links.

## Forms

- **The name of a field stands inside it** ([Field](../web/ui/Field.tsx)) and moves to its top as soon as somebody wants to type. So a form is a few calm boxes, and the name never goes away.
- **An example shows up where the text goes,** and only while the field has the focus. That is where help belongs, rather than in a line below. Below a field stands an error, or the rare thing that has to be known and can't be seen, such as who reads it.
- Nothing says "optional". The few fields that are needed say so once they are missing.
- **The title is the question** that the page asks: "What would Leo like?", "Who do you want to share with?". There is no paragraph below it.
- Whatever is chosen from a few things has a picture and two or three words. An explanation stands below the one that is chosen, and not below all of them.
- Something that is on or off is a [Switch](../web/ui/Switch.tsx), and its words stay the same: "Show to Family".
- A link from a shop fills in the rest, wherever it is pasted: into the quick field on the list, as the name of an idea, or where the link belongs.

## Buttons

There are six, in [web/ui/Button.tsx](../web/ui/Button.tsx).

| Look | For |
| --- | --- |
| `primary` | The one thing to do next. At most one for each card or form. On the way to **What was chosen** that is the way back, because nobody can forget what they saw |
| `secondary` | The other choice beside it |
| `choice` | One of several equal choices, such as the options of an idea |
| `quiet` | Actions beside more important ones |
| `plain` | Ways out, and whatever ends or removes something |
| `row` | Things to do that are rarely needed, as one list in a [Panel](../web/owner/Panel.tsx) |

- A button that goes away must not let another one slide into its place. A second press would hit the wrong one.
- **The button says what happens now.** The one that makes a link says **Share** on a phone, because it opens the menu of the phone, and **Copy link** where there is no such menu. The next page says that it was copied, and has the address and the buttons once more.
- A press on a button that replaces itself keeps the focus on the page. The new button is the same element, or the focus moves to the heading that says what happened.
- A button that says something else while it works keeps its width (`Words`), or the one beside it would move. So those words must not be longer than the usual ones, in any language.
- If an option comes from several shops, these stand below the button. Beside it, it would seem to belong to one of them.
- A button that waits for an answer and stays afterwards is `busy`, not `disabled`. A disabled button drops the focus, and people with a keyboard would start again at the top of the page.
- Anything that cannot be undone asks first, in place, with [Question](../web/ui/Question.tsx). There are no dialogs.

## Words

- Say what happens, not what the software does. "Only you see this" and not "Private item".
- Buttons are verbs, and the message that follows uses the same verb.
- Errors say what to do next, and never blame anyone.
- A **link** is what an organiser sends. Its **address** can be replaced, and the link stays the same.
- All texts live in `messages/` in seven languages. All of them are longer than English, so look at every new screen in German and French at 320 pixels.
- What people write about ideas is shown in the language of the reader (`web/ui/translation.ts`). Wherever that happens, `TranslatedNotice` says so once and offers the original. Forms always show what was really written, because that is what gets saved.

## Accessibility

WCAG 2.2 AA is the minimum. Browser tests check every screen on five devices with axe. They also fail if anything to press is too small, if anything scrolls sideways at 320 pixels, or if words are lost once someone sets letters and lines further apart. `tests/e2e/keyboard.spec.ts` goes through everything a guest and an organiser mainly do with nothing but a keyboard, and looks at every stop on the way.

- Everything to press is at least 44 pixels wide and high. A link in a row is as large as the row.
- Colour is never the only sign. A chosen toggle also has a mark, and a parcel also has a text.
- Long words get a second line. What people typed is never cut off, except for the line of details below an idea, which are all behind its link.
- With the high contrast colours of Windows, shadows and backgrounds are gone. Cards get an outline there, buttons a border or a line below, and whatever is only a picture keeps its colours with `only-colour`. Never put that around words.
- What moves says what happens: a gift gets wrapped, a switch slides, a row opens, and the name of a field makes room. Nothing moves to decorate, and nothing at all for people who asked their device for less movement. While a page loads, empty cards show its shape. They stand still, and appear only if it takes longer than a moment.
- A region that announces something is on the page before its text changes.
- A new page moves the focus to its heading.
- Dragging always has buttons that do the same.

## How this was tested

Each round of the redesign was photographed on phones and a desktop, with long words, in German at 320 pixels, and in all three themes. An independent review then looked for whatever confuses people. What it found led to the last round: ideas that stayed hidden without anyone noticing, a gift that looked like somebody else's in a second browser, and a preview that promised too much.

Once all features were there, every screen was reviewed again, and twenty rounds of changes each had to hold up against the same pictures and measurements. Then somebody who knew nothing about them compared the old and the new pictures of 22 screens. The first verdict was sobering: for guests, little had improved, because each gift still filled a whole screen of a phone. That is why pictures now stand beside the names. In the second comparison the new version was better on 15 screens, equal on 7 and worse on none. The flaws it still found are fixed: pictures too small to make out, a warning that had become too short, and a way of sorting that nobody would find.

Later, somebody used the app and found that adding an idea and sharing a list had too much text. Both were taken apart: every sentence had to say why it was there, and most could not. What was asked in a second step is now decided in advance and can be changed, and help moved into the fields. The form of an idea went from 139 words to 54 and fits on one screen of a desktop, and sharing from a phone takes two presses instead of five.

Nobody outside the project has tested it unassisted yet. The unassisted sessions in M4 of the [plan](implementation-plan.md) are the real test.
