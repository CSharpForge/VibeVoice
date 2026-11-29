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

function pick<T>(items: T[]): T {
  const [value] = crypto.getRandomValues(new Uint32Array(1));
  return items[value % items.length];
}

// A friendly random name such as "Swift Otter", for people who leave the
// display name empty. It is only a label and is not secret.
export function randomName(): string {
  return `${pick(ADJECTIVES)} ${pick(ANIMALS)}`;
}
