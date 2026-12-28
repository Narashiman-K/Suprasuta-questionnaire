// Every puzzle: id | theme | name | what it is | how to play (boards only). One line each. The app, the server and the tests all read this list.
export const THEMES: Record<string, string> = { n: 'Numbers', w: 'Words', s: 'Seeing and space', a: 'Attention and speed', m: 'Memory', l: 'Logic and strategy' };
const LIST = `
maths|n|Mental arithmetic|Ten sums in your head.
sequence|n|Number patterns|Find the rule and say what comes next.
sign|n|Missing sign|Which sign makes the sum true?
gap|n|Fill the gap|Find the number that is missing from a sum.
bigger|n|Which is bigger?|Compare two sums at speed.
roughly|n|Close enough|Estimate without working it out.
fraction|n|Biggest slice|Pick the largest fraction.
sale|n|Sale price|Take the discount off.
change|n|Correct change|Add up a small bill and work out the change.
howlong|n|How long?|Time between two clock times.
clock|n|Read the clock|Tell the time from the hands.
roman|n|Roman numbers|Turn XIV into 14.
binary|n|Computer numbers|Read numbers made of ones and noughts.
prime|n|Prime hunt|Spot the number that nothing divides.
divides|n|Divides exactly|Find the number that goes in with nothing left.
middle|n|In the middle|Find the middle value of a jumble.
average|n|Average|Level out a few numbers.
magic|n|Magic square|Every line has the same total.
pyramid|n|Number pyramid|Each box is the sum of the two below.
chain|n|Keep it in your head|Follow a chain of steps that disappear.
ages|n|How old?|Small puzzles about ages.
journey|n|Speed and distance|How far, how fast, how long.
weekday|n|What day is it?|Count days forwards and backwards.
dice|n|Hidden dice|Work out the sides you cannot see.
recipe|n|Scale the recipe|Cook for a different number of people.
coins|n|Fewest coins|Make an amount with as few coins as possible.
algebra|n|Shape sums|Each shape stands for a number.
zero|n|Above and below zero|Temperatures that cross zero.
order|n|Smallest to largest|Put fractions, percentages and decimals in order.
target|n|Make the total|Choose numbers that add up to the target.|Tap numbers to choose them. Tap again to put one back.
reach|n|Reach the number|Combine numbers with + − × ÷ until you hit the goal.
strike|n|Strike out|Cross out numbers so that every line adds up.|Tap a number to cross it out. What is left in each row and column must add up to the number at the end of it.
snake|n|Number snake|One path runs through every square.|Fill in the numbers so that each one touches the next, side by side, from 1 to the last.
anagram|w|Mixed letters|Rearrange letters into a word.
opposite|w|Opposites|Find the word that means the reverse.
same|w|Same meaning|Find the word that means nearly the same.
oddword|w|Odd word out|Three belong together. One does not.
sortword|w|Sort it fast|Does the word belong to the group?
analogy|w|This is to that|Find the pair that matches.
vowels|w|Missing vowels|Read a word without its vowels.
ladder|w|One letter at a time|Find the step between two words.
compound|w|Word joiner|One word completes all three.
proverb|w|Finish the saying|Complete an old proverb.
spelling|w|Spelling check|Pick the one correct spelling.
alpha|w|Dictionary order|Which word comes first?
rhyme|w|Rhymes|Match the sound, not the spelling.
homophone|w|Sounds the same|Choose the right word for the sentence.
letters|w|Count the letters|How often does one letter appear?
backwards|w|Backwards|Read a word from right to left.
cipher|w|Secret code|Undo a simple code.
inside|w|Words inside words|What can be made from these letters?
capitals|w|Capital cities|Match countries and capitals.
sentence|w|Rebuild the sentence|Put jumbled words back in order.
wordsearch|w|Word search|Find words hidden in a grid.|Tap the first letter of a word, then its last letter.
guess|w|Guess the word|Find a word letter by letter.
mirror|s|Mirror|Copy a pattern as a mirror would show it.
turned|s|Turn it round|Find the same shape, rotated.
oddturn|s|Impostor|One shape is a mirror image. Which?
matrix|s|Complete the pattern|Find the picture that belongs in the gap.
shapeseq|s|What comes next?|Follow a line of shapes.
cubes|s|Count the cubes|Some are hidden behind others.
squares|s|How many squares?|Count squares of every size.
symmetry|s|True mirror?|Are both halves the same? Decide fast.
fold|s|Folded paper|Picture the paper opened out again.
facing|s|Which way now?|Keep track of your turns.
walk|s|Where are you?|Follow a walk in your mind.
patch|s|Missing piece|Use the mirror pattern to fill a hole.
overlay|s|Two sheets|Lay one pattern over another.
longest|s|Longest line|Compare lengths by eye.
angle|s|Guess the angle|Judge an angle by eye.
shade|s|Shades|Find the slightly lighter square.
front|s|From the front|Imagine a building from its plan.
tangle|s|Tangled lines|Follow one line with your eyes.
mirrorclock|s|Clock in the mirror|Tell the time the wrong way round.
net|s|Fold a cube|Which sides end up opposite?
maze|s|Maze|Find the way to the star.|Tap a square you can reach in a straight line.
pipes|s|Pipes|Turn the pieces until everything joins.|Tap a piece to turn it.
slide|s|Sliding tiles|Put the tiles back in order.|Tap a tile beside the gap to slide it. Finish with 1 at the top left and the gap at the bottom right.
look|a|At a glance|Take in the middle and the edge at the same moment.
stroop|a|Ink, not word|Name the colour of the ink. Skip this one if colours are hard to tell apart.
flanker|a|Middle arrow|Ignore the arrows around it.
against|a|Do the opposite|Press the reverse of what you see.
switch|a|Switch the rule|The rule changes with the frame.
coding|a|Symbol key|Match symbols to numbers at speed.
twins|a|Same or different?|Compare two codes.
inturn|a|Count up|Find the numbers in order.
trail|a|Two trails|Switch between numbers and letters.
cancel|a|Find them all|Mark every copy of one letter.
spotodd|a|Spot the odd one|One of these is not like the others.
cups|a|Follow the cup|Keep your eye on the ball.
dots|a|How many dots?|A moment to look, then say how many.
reflex|a|Quick tap|Wait for green, then tap.
seconds|a|Feel the time|Stop the clock without seeing it.
pairs|m|Pairs|Turn over two cards at a time.
lightson|m|Repeat the lights|Tap back the order you saw.
wherewas|m|Where was it?|Remember what was where.
nback|m|One before|Compare each letter with an earlier one.
digitsback|m|Digits backwards|Hold a number and turn it round.
story|m|Short story|Read once, then answer.
tray|m|What is missing?|One thing leaves the tray.
glimpse|m|Quick look|Shapes for a moment, then a question.
prices|m|Remember the price|Which thing cost what?
logic|l|Does it follow?|Tell a sound conclusion from one that only sounds right.
sudoku|l|Small sudoku|Six rows, six columns, one solution.
shapesudoku|l|Shape sudoku|Four shapes, once in each row, column and box.|Choose a square, then a shape.
bigsudoku|l|Full sudoku|The classic nine by nine.|Every row, column and box holds 1 to 9 once each. Choose a square, then a number.
signs|l|More or less|A number grid with greater-than signs.|Every row and column holds each number once. The signs between squares must be true.
skyline|l|Skyline|Place towers so the view is right.|Every row and column holds 1 to 4 once: the heights of towers. The numbers outside say how many towers you can see from there. Tall ones hide short ones.
cages|l|Sum cages|Sudoku with small sums.|Every row and column holds 1 to 4 once. Each outlined group makes the number shown, using the sign beside it.
twosorts|l|Black and white|Never three in a row.|Every row and column has three of each. Never three of the same side by side.
picture|l|Number picture|Uncover a picture from its numbers.|The numbers give the lengths of the filled runs in each row and column, in order. Tap to fill a square.
mines|l|Find the mines|Work out where they must be.|Each number says how many mines touch that square, corners included. Tap the empty squares that hide a mine.
queens|l|Queens|None may attack another.|Place one queen in every row. No two may share a row, a column or a diagonal.
sets|l|Three that match|Find the one matching trio.|Find three cards where the shape is all the same or all different, and so are the colour and the count.
hanoi|l|Tower|Move a tower one disc at a time. Plan before you touch.
code|l|Break the code|Work out four hidden pegs from the clues.
lights|l|Lights out|Switch everything off.|Tapping a square switches it and its neighbours.
flood|l|One colour|Fill the board from the corner.|Choose a colour. The patch in the top left corner takes it and grows.
knight|l|Knight’s path|Hop to the star.|The knight moves two squares one way and one to the side. The shaded squares are the ones it can reach.
pegs|l|Last one standing|Jump until one is left.|Tap a piece, then an empty place two away. It jumps over its neighbour, which is removed.
frogs|l|Swap the frogs|Two teams change places.|Tap a frog. It steps forward into the gap, or jumps over one other frog.
jugs|l|Water jugs|Measure without a scale.|Tap the jug to pour from, then the one to pour into. It pours until one is empty or the other is full.
river|l|Cross the river|Get everyone over safely.|The boat takes you and one other. The first pair and the middle pair cannot be left alone together.
nim|l|Last stone wins|Outplay the computer.|Take as many as you like from one row. Whoever takes the last stone wins. You can always win if you play well.
truth|l|Truth and lies|Who can be believed?
whose|l|Whose is it?|Use clues to match people and things.
tallest|l|In what order?|Put people in order from clues.
wason|l|Check the rule|What do you need to look at?
chance|l|Better chance|Judge the odds, not the numbers.
flaw|l|Spot the trick|Name what is wrong with an argument.
trap|l|Do not rush|The first answer is usually wrong.
balance|l|Balance|Work out what weighs the same.`;
export type Entry = { id: string; theme: string; name: string; what: string; how?: string };
export const CATALOGUE: Entry[] = LIST.trim().split('\n').map((l) => { const [id, theme, name, what, how] = l.split('|'); return { id, theme, name, what, how }; });
