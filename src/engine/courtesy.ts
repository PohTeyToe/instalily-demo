// Keep this list small and explicit. A capital letter alone is never evidence
// that a word in a request is a person's name.
const givenNames = new Set(`
Aarav Aaron Abby Abdul Adam Adrian Aiden Aisha Alan Albert Alex Alexander Alexandra Ali Alice
Alicia Alina Alison Alyssa Amanda Amber Amelia Amir Amira Amy Ana Andrea Andrew Angela Anika
Anil Anita Ann Anna Anne Anthony Antonio Arjun Arun Ash Ashley Austin Ava Ayla Barbara Ben
Benita Benjamin Beth Bianca Bill Billy Blake Bob Bonnie Brandon Brenda Brian Brianna Bruce
Bruno Bryan Caleb Cameron Carl Carla Carlos Carmen Carol Caroline Casey Catherine Cecilia Chad
Charles Charlie Charlotte Chen Chloe Chris Christian Christina Christine Christopher Claire
Clara Claudia Colin Connor Cynthia Dan Dana Daniel Danielle David Dawn Dean Debra Deepa Dennis
Derek Dev Dhruv Diana Diane Diego Divya Dominic Donna Douglas Dylan Edith Eduardo Edward Elena
Eli Elias Eliot Elise Elizabeth Ella Ellie Elsa Emiko Emily Emma Enrique Eric Erica Erin Ethan
Eva Evan Evelyn Ezra Farah Fatima Felix Fernando Fiona Frances Francisco Francois Frank Fred
Gabriel Gabriela Gary George Georgia Gerald Gia Grace Greg Gregory Hana Hannah Harry Haruto
Hassan Heather Helen Henry Hugo Ian Ibrahim Ida Ina Iris Isaac Isabel Isabella Ivan Jack Jackie
Jacob Jade Jake James Jamie Jane Jasmine Jason Javier Jay Jean Jenna Jennifer Jenny Jeremy
Jerry Jessica Jill Jim Jin Jo Joan Joanna Joe Joel John Jonas Jonathan Jordan Jose Joseph Josh
Joshua Juan Jules Julia Julie June Justin Kai Karen Kate Katherine Katie Kay Kelly Kevin Kim
Kimberly Kiran Kit Kyle Lara Laura Lauren Leah Lee Lena Leo Leonard Leslie Li Liam Lilly Lily
Lin Linda Lisa Logan Louis Lucas Luis Madison Mahesh Marcus Maria Marie Mario Mark Martin Mary
Matt Matthew Max Maya Megan Mei Mia Michael Michelle Miguel Mike Mira Mo Mohammed Monica Morgan
Muhammad Nancy Naomi Natalie Nathan Nathaniel Neha Neil Nicholas Nick Nicole Nina Noah Nora
Oliver Olivia Omar Oscar Pablo Parker Pat Patricia Patrick Paul Peter Philip Priya Rachel Raj
Ravi Rebecca Richard Rina Rob Robert Rohan Rosa Ruby Ryan Sam Samantha Samuel Sanjay Sara Sarah
Sasha Scott Sean Sebastian Sharon Shreya Sid Simon Sofia Sonia Sophia Stephan Stephanie Stephen
Steve Steven Stuart Sunil Susan Suzanne Tara Taylor Teresa Tessa Theo Thomas Tiffany Tim
Timothy Tina Tom Tony Tyler Valerie Vanessa Vera Victor Victoria Vincent Vivian Wei Wendy
William Xavier Yasmin Yuki Zachary Zain Zara Zoe
`.trim().toLowerCase().split(/\s+/))

const group = /^(?:team|all|there|folks|everyone|sir|madam)$/i
const opening = /^[ \t]*(?:hi|hello|hey|dear|good morning|good afternoon)(?=[\s,!]|$)/gim
const closing = /(?:, *|(?<!\S))(?:thanks|thank you|(?:best |kind )?regards|best|cheers|sincerely)(?=[\s,.!]|$)/i

// Both ends of the email use the original spelling and identical boundaries.
// Leave every word outside the proven frame in the item grammar.
function frame(body: string, match: RegExpExecArray) {
  let end = match.index + match[0].length
  const recipient = /^(?:[ \t]*,\s*|\s+)([a-z]+)(?=[\s,.!]|$)/i.exec(body.slice(end))
  if (recipient) {
    const name = recipient[1]
    if (group.test(name)) end += recipient[0].length
    else if (/^[A-Z]/.test(name) && givenNames.has(name.toLowerCase())) {
      end += recipient[0].length
      const initial = /^[ \t]+[A-Z]\.?(?=[\s,!]|$)/.exec(body.slice(end))
      if (initial) end += initial[0].length
    }
  }
  if (/[,.!]/.test(body.charAt(end))) end++
  return { start: match.index + match[0].search(/\S/), end }
}

export function* courtesies(body: string) {
  const signoff = closing.exec(body)
  for (const m of body.matchAll(opening)) {
    if (signoff && m.index >= signoff.index) break
    const range = frame(body, m)
    if (signoff && range.end > signoff.index) break
    yield { ...range, word: 'G' }
  }
  if (signoff) {
    const range = frame(body, signoff)
    // Keep a boundary before any unclaimed suffix. Even a unit here
    // must not change the quantity of the item before the sign-off.
    yield { ...range, word: body.slice(range.end).trim() ? 'C' : 'courtesy' }
  }
}
