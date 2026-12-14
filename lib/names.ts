const ADJECTIVES = [
  "Amber", "Brave", "Calm", "Clever", "Cosmic", "Crisp", "Dapper", "Eager",
  "Gentle", "Golden", "Happy", "Jolly", "Lucky", "Mellow", "Nimble", "Plucky",
  "Quiet", "Rapid", "Sunny", "Swift", "Witty", "Zesty",
];

const ANIMALS = [
  "Badger", "Beaver", "Heron", "Falcon", "Fox", "Gecko", "Hedgehog", "Ibis",
  "Koala", "Lynx", "Marmot", "Narwhal", "Otter", "Panda", "Puffin", "Quokka",
  "Raven", "Seal", "Tiger", "Walrus", "Wombat", "Yak",
];

// Rejection sampling: values in the last partial block of the 32-bit range are
// redrawn, so every item is equally likely (a plain modulo would favor some).
function pick<T>(items: T[]): T {
  const limit = 2 ** 32 - (2 ** 32 % items.length);
  let value: number;
  do {
    [value] = crypto.getRandomValues(new Uint32Array(1));
  } while (value >= limit);
  return items[value % items.length];
}

// A friendly random name such as "Swift Otter", for people who leave the
// display name empty. It is only a label and is not secret.
export function randomName(): string {
  return `${pick(ADJECTIVES)} ${pick(ANIMALS)}`;
}
