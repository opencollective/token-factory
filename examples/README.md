# Token Factory Examples

This directory contains practical examples demonstrating how to use the Token Factory library.

## Available Examples

### 1. Localhost Example

**Location**: `localhost/`

Run the Token Factory on a local Ethereum blockchain for testing and development.

**Features**:
- ✅ No testnet ETH required
- ✅ Fast transactions (instant confirmation)
- ✅ Complete control over the blockchain
- ✅ Perfect for development and testing

**Quick Start**:
```bash
cd localhost
./start_localchain.sh  # Terminal 1 - starts blockchain
deno run --allow-all run.ts  # Terminal 2 - runs example
```

[Full Documentation →](./localhost/README.md)

---

### 2. Base Sepolia Example

**Location**: `base_sepolia/`

Run the Token Factory on the Base Sepolia testnet (real blockchain).

**Features**:
- 🌐 Real testnet environment
- 🔗 Public transaction history on BaseScan
- 🎯 Perfect for pre-production testing
- 💰 Requires testnet ETH (free from faucet)

**Quick Start**:
```bash
cd base_sepolia
echo "0xyour_private_key" > .privatekey  # Add your key
deno run --allow-all run.ts
```

[Full Documentation →](./base_sepolia/README.md)

---

### 3. Gnosis Chiado Example

**Location**: `gnosis_chiado/`

Run the Token Factory on the Gnosis Chiado testnet (Gnosis Chain testnet).

**Features**:
- ⚡ Ultra-fast transactions (~5 second blocks)
- 💰 Extremely low gas costs (much cheaper than Base)
- 🌐 Real testnet environment
- 🔗 Public transaction history on Blockscout
- 🚰 Easy testnet xDAI from faucet

**Quick Start**:
```bash
cd gnosis_chiado
echo "0xyour_private_key" > .privatekey  # Add your key
deno run --allow-all run.ts
```

[Full Documentation →](./gnosis_chiado/README.md)

---

## What These Examples Demonstrate

All examples follow the same workflow to show the complete Token Factory functionality:

### 1. 🎨 Deploy a Token
Create a new ERC20 token with:
- Custom name and symbol
- Built-in burn functionality
- Role-based access control

### 2. 💰 Mint Tokens
Mint tokens to a user using their Discord ID:
```ts
await token.mintTo(10, "discord:12345");
```

### 3. ↔️ Transfer Tokens
Transfer tokens between users with automatic Safe deployment:
```ts
await token.transfer("discord:12345", "discord:6789", 5);
```

### 4. 🔥 Burn Tokens
Burn tokens from any user:
```ts
await token.burnFrom(5, "discord:12345");
```

### 5. 📊 Check Balances
Display final token balances for all accounts.

---

## Example Code Structure

Each example contains:

```
example_name/
├── README.md           # Detailed documentation
├── run.ts             # Main example script
├── .privatekey        # Private key (auto-generated, gitignored)
└── .env               # Environment variables (auto-generated)
```

---

## Core Concepts Demonstrated

### 🔐 Safe Wallet Integration

Every user gets a Safe (Gnosis Safe) wallet:
- **Deterministic addresses**: Same user ID → same address
- **Auto-deployment**: Wallets deploy only when needed
- **Centralized control**: Deployer pays all gas fees

### 👤 User Identifiers

Three ways to identify users:

1. **Discord users**: `discord:123456789`
2. **Email addresses**: `email:user@example.com`
3. **Ethereum addresses**: `0x1234...5678`

### ⛽ Gas Payment Model

All gas is paid by the deployer:
```
User Action → Token Factory → Blockchain
                    ↓
              Deployer pays gas
```

This enables a seamless user experience where community members don't need crypto knowledge.

---

## Choosing Your Example

| Feature | Localhost | Base Sepolia | Gnosis Chiado |
|---------|-----------|--------------|---------------|
| **Speed** | Instant | ~2-5 seconds | ~5 seconds |
| **Cost** | Free | Free (testnet) | Free (testnet) |
| **Gas Cost** | N/A | Medium | Ultra-low |
| **Setup** | Start local node | Get testnet ETH | Get testnet xDAI |
| **Use Case** | Development | Testing | Testing + Gas optimization |
| **Blockchain** | Temporary | Persistent | Persistent |
| **Explorer** | None | BaseScan | Blockscout |
| **Native Token** | ETH | ETH | xDAI |

**Recommendation**:
1. Start with **localhost** for development
2. Move to **gnosis_chiado** or **base_sepolia** for testing
3. Deploy to **gnosis** (mainnet) or **base** (mainnet) for production
   - Choose **Gnosis** for ultra-low costs and stable fees
   - Choose **Base** for larger ecosystem and Coinbase integration

---

## Common Operations

### Check Token Balance

```ts
const balance = await token.getBalance("discord:12345");
console.log(`Balance: ${formatUnits(balance, 6)} CT`);
```

### Check if Safe is Deployed

```ts
const isDeployed = await token.isDeployed("discord:12345");
console.log(`Safe deployed: ${isDeployed}`);
```

### Get Safe Address

```ts
const address = token.getUserAddress("discord", "12345");
console.log(`Safe address: ${address}`);
```

### Grant Minter Role

```ts
await token.addMinter("discord:12345");
// Now discord:12345 can mint tokens
```

### Revoke Minter Role

```ts
await token.removeMinter("discord:12345");
// discord:12345 can no longer mint
```

---

## Production Checklist

Before deploying to mainnet:

- [ ] Test thoroughly on localhost
- [ ] Test on Base Sepolia testnet
- [ ] Secure your private keys (use env vars or key management)
- [ ] Set up a backup private key
- [ ] Document your governance model
- [ ] Plan for key rotation
- [ ] Consider multi-sig for the deployer role
- [ ] Set up monitoring and alerts
- [ ] Have a community fork plan

---

## Troubleshooting

### "Private key not found"

Create a `.privatekey` file with your private key:
```bash
echo "0xyour_private_key_here" > .privatekey
```

### "Insufficient funds"

**Localhost**: Make sure `./start_localchain.sh` is running

**Base Sepolia**: Get testnet ETH from the faucet:
- https://portal.cdp.coinbase.com/products/faucet?token=ETH&network=base-sepolia

**Gnosis Chiado**: Get testnet xDAI from the faucet:
- https://faucet.gnosischain.com/?chain=chiado

### "Safe contracts not deployed"

**Localhost**: Run `./start_localchain.sh` to deploy them

**Base Sepolia**: Safe contracts are already deployed at canonical addresses

**Gnosis Chiado**: Safe contracts are already deployed at canonical addresses

### "Transaction failed"

Check the transaction on a block explorer:
- **Localhost**: Check console logs
- **Base Sepolia**: https://sepolia.basescan.org
- **Gnosis Chiado**: https://gnosis-chiado.blockscout.com

---

## Next Steps

1. **Run the localhost example** to get familiar with the API
2. **Try the gnosis_chiado or base_sepolia example** to experience real blockchain transactions
3. **Compare gas costs** between different networks
4. **Modify the examples** to test your specific use case
5. **Read the full documentation** in the main [README.md](../README.md)
6. **Integrate into your application** (Discord bot, web app, etc.)

---

## Learn More

- [Token Factory Documentation](../README.md)
- [Safe Documentation](https://docs.safe.global/)
- [Base Documentation](https://docs.base.org/)
- [Gnosis Chain Documentation](https://docs.gnosischain.com/)
- [ERC20 Token Standard](https://eips.ethereum.org/EIPS/eip-20)

---

## Support

Found an issue or have questions?
- Open an issue on GitHub
- Check the documentation
- Review the example code

Happy building! 🚀
