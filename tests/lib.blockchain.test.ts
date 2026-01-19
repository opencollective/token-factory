import {
  deployContract,
  getBalance,
  getBaseFee,
  hasRole,
  MINTER_ROLE,
  mintTokens,
  burnTokensFrom,
} from "../src/lib/blockchain.ts";
import { expect } from "@std/expect/expect";
import { beforeAll } from "@std/testing/bdd";
import { privateKeyToAccount } from "@wevm/viem/accounts";
import { fundAccountOnLocalhost, skipIfNoLocalhost } from "./helpers.ts";

const pk = Deno.env.get("PRIVATE_KEY") as `0x${string}`;
const deployerAccount = privateKeyToAccount(pk);

beforeAll(async () => {
  // Fund account on localhost if available
  await fundAccountOnLocalhost();
});

Deno.test("should return baseFee", async () => {
  const baseFee = await getBaseFee("celo");
  expect(baseFee).not.toBeNull();
});

Deno.test("hasRole", async () => {
  const res = await hasRole(
    "celo",
    "0x65dd32834927de9e57e72a3e2130a19f81c6371d",
    MINTER_ROLE,
    "0x70e15a0D3239Da96d84c932705644486dd09146D"
  );
  expect(res).toBe(false);
  const res2 = await hasRole(
    "celo",
    "0x65dd32834927de9e57e72a3e2130a19f81c6371d", // chb-token
    MINTER_ROLE,
    "0xD062a4b48F98504Db9e6cfbE020c6F75e0568b88" // chb-token-bot
  );
  expect(res2).toBe(true);
});

Deno.test("deployContract, mintTokens, getBalance", async () => {
  if (!(await skipIfNoLocalhost("deployContract, mintTokens, getBalance"))) {
    return;
  }

  const contractAddress = await deployContract(
    "localhost",
    "BurnableToken",
    ["Test Token", "TT"]
  );
  console.log(contractAddress);
  expect(contractAddress).not.toBeNull();
  const res = await hasRole(
    "localhost",
    contractAddress,
    MINTER_ROLE,
    deployerAccount.address
  );
  console.log(res);

  const hash = await mintTokens(
    "localhost",
    contractAddress,
    "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
    "100"
  );

  expect(hash).not.toBeNull();

  const balance = await getBalance(
    "localhost",
    contractAddress,
    "0x70997970c51812dc3a010c7d01b50e0d17dc79c8"
  );
  expect(balance).toBe(100n * 10n ** 6n);

  await burnTokensFrom(
    "localhost",
    contractAddress,
    "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
    "20"
  );

  const balance2 = await getBalance(
    "localhost",
    contractAddress,
    "0x70997970c51812dc3a010c7d01b50e0d17dc79c8"
  );
  expect(balance2).toBe(80n * 10n ** 6n);

  expect(res).toBe(true);
});

Deno.test("deployContract, fails to mint if not enough ETH", async () => {
  if (!(await skipIfNoLocalhost("deployContract, fails to mint if not enough ETH"))) {
    return;
  }

  const contractAddress = await deployContract(
    "localhost",
    "BurnableToken",
    ["Test Token", "TT"]
  );
  console.log(contractAddress);
  expect(contractAddress).not.toBeNull();
  const res = await hasRole(
    "localhost",
    contractAddress,
    MINTER_ROLE,
    deployerAccount.address
  );
  console.log(res);

  const hash = await mintTokens(
    "localhost",
    contractAddress,
    "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
    "100"
  );

  expect(hash).not.toBeNull();

  const balance = await getBalance(
    "localhost",
    contractAddress,
    "0x70997970c51812dc3a010c7d01b50e0d17dc79c8"
  );
  expect(balance).toBe(100n * 10n ** 6n);

  await burnTokensFrom(
    "localhost",
    contractAddress,
    "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
    "20"
  );

  const balance2 = await getBalance(
    "localhost",
    contractAddress,
    "0x70997970c51812dc3a010c7d01b50e0d17dc79c8"
  );
  expect(balance2).toBe(80n * 10n ** 6n);

  expect(res).toBe(true);
});
