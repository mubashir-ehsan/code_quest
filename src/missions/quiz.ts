import type { Mission } from './missions';

export interface QuizQuestion {
  question: string;
  options: string[];
  answer: number;
  explanation: string;
}

const QUIZZES: Record<number, QuizQuestion[]> = {
  1: [{ question: 'Where does a C++ program start running?', options: ['At the first function you write', 'In int main()', 'At the last line', 'At #include'], answer: 1, explanation: 'Every C++ program begins execution inside int main().' },
      { question: 'What must end most C++ statements?', options: ['A comma', 'A colon', 'A semicolon', 'A dot'], answer: 2, explanation: 'The semicolon ; tells C++ where a statement ends.' }],
  2: [{ question: 'If you write moveForward(); twice, what happens?', options: ['Q-BOT moves twice, in order', 'Only the second command runs', 'Nothing happens', 'Q-BOT turns around'], answer: 0, explanation: 'Programs run commands one after another, in the order written.' }],
  3: [{ question: 'What does int steps = 2; do?', options: ['Declares a variable named steps with value 2', 'Prints the number 2', 'Loops twice', 'Ends the program'], answer: 0, explanation: 'A variable declaration creates storage and gives it an initial value.' }],
  4: [{ question: 'What does cout << energy; do?', options: ['Stores energy', 'Prints the value of energy', 'Adds 1 to energy', 'Declares a variable'], answer: 1, explanation: 'cout writes values to the console; << sends the value to output.' }],
  5: [{ question: 'If energy is 8, which branch runs for if (energy > 5)?', options: ['The if branch', 'The else branch', 'Both branches', 'Neither branch'], answer: 0, explanation: '8 > 5 is true, so the if branch runs.' }],
  6: [{ question: 'How many times does for (int i = 0; i < 3; i++) repeat?', options: ['2', '3', '4', 'Forever'], answer: 1, explanation: 'i takes values 0, 1 and 2 — three iterations.' }],
  7: [{ question: 'What must happen inside a while loop to avoid an infinite loop?', options: ['Nothing', 'Print output', 'Change the condition variable', 'Call return'], answer: 2, explanation: 'The condition must eventually become false, usually by changing a variable.' }],
  8: [{ question: 'What is the index of the first element in a C++ array?', options: ['1', '0', '-1', 'It depends'], answer: 1, explanation: 'C++ arrays are zero-indexed: a[0] is the first element.' }],
  9: [{ question: 'Why write a function?', options: ['To make programs longer', 'To name and reuse a block of code', 'To skip main()', 'To store text'], answer: 1, explanation: 'Functions group code into named, reusable units.' }],
  10: [{ question: 'Which structure repeats commands a known number of times?', options: ['if', 'else', 'for', 'return'], answer: 2, explanation: 'A for loop is ideal when you know how many repetitions you need.' }],
  11: [{ question: 'What is an algorithm?', options: ['A type of variable', 'A step-by-step procedure to solve a problem', 'A C++ keyword', 'A game object'], answer: 1, explanation: 'An algorithm is a precise sequence of steps that solves a problem.' }],
  12: [{ question: 'Which of these is a string literal?', options: ['int x', 'RESTORED', '"RESTORED"', 'return 0'], answer: 2, explanation: 'String literals are written inside double quotes.' }],
};

export function getQuiz(mission: Mission): QuizQuestion[] {
  const specific = QUIZZES[mission.id];
  if (specific) return specific;
  return [{
    question: `Which concept does "${mission.title}" practice?`,
    options: [mission.concept, 'Random guessing', 'Copying code', 'Deleting commands'],
    answer: 0,
    explanation: `This mission practices ${mission.concept}.`,
  }];
}
