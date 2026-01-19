# Token Factory - Gnosis Chiado Example

This example demonstrates how to use the Token Factory on the Gnosis Chiado testnet.

## Prerequisites

- Deno runtime installed
- Contracts compiled (run once): `cd hardhat && npx hardhat compile`

## Quick Start

```bash
# First time only: compile contracts
cd hardhat && npx hardhat compile && cd ..

# Run the example
cd examples/gnosis_chiado
deno run --allow-all run.ts
```

The script will:
- Create a new private key and save it in .privatekey (if needed)
- Check your deployer balance
- Deploy a new token
- Mint 10 tokens to `discord:12345`
- Transfer 5 tokens to `discord:6789`
- Burn the remaining 5 tokens
- Display final balances

## What the Example Does

The `run.ts` script demonstrates the complete Token Factory workflow on Gnosis Chiado testnet:

1. **Balance Check** - Verifies you have enough xDAI for gas
2. **Deploy Token** - Creates a new ERC20 token on Gnosis Chiado
3. **Mint Tokens** - Mints 10 tokens to `discord:12345`
4. **Transfer Tokens** - Transfers 5 tokens from `discord:12345` to `discord:6789`
5. **Burn Tokens** - Burns the remaining 5 tokens from `discord:12345`
6. **Show Balances** - Displays final balances for all accounts

## Gnosis Chiado Network Details

- **Chain ID**: 10200
- **RPC URL**: https://rpc.chiadochain.net
- **Block Explorer**: https://gnosis-chiado.blockscout.com
- **Faucet**: https://faucet.gnosischain.com/?chain=chiado
- **Native Token**: xDAI (test)

## Safe Contracts on Gnosis Chiado

⚠️ **Important**: Gnosis Chiado has Safe v1.3.0 deployed (not v1.4.1). The example script automatically configures the correct addresses:

- **SafeL2 Singleton v1.3.0**: `0x3E5c63644E683549055b9Be8653de26E0B4CD36E`
- **SafeProxyFactory v1.3.0**: `0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2`
- **FallbackHandler v1.3.0**: `0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4`

These addresses are pre-configured in `run.ts` and will be used automatically.

### Safe Version Support

The Token Factory supports multiple Safe versions across different chains:

| Chain | Safe Version | ProxyCreation Event |
|-------|--------------|---------------------|
| Gnosis Chiado | v1.3.0 | Non-indexed parameters |
| Gnosis | v1.3.0 | Non-indexed parameters |
| Base Sepolia | v1.4.1 | Indexed proxy parameter |
| Base | v1.4.1 | Indexed proxy parameter |
| Polygon | v1.4.1 | Indexed proxy parameter |
| Localhost | v1.3.0 | Non-indexed parameters |

The library automatically uses the correct ABI based on the chain you're deploying to.

## Getting Test xDAI

1. Visit the Gnosis Chiado faucet: https://faucet.gnosischain.com/?chain=chiado
2. Enter your deployer address (will be shown when you run the script)
3. Request test xDAI
4. Wait a few seconds for the transaction to confirm
5. Run the example script again

You'll need approximately 0.01 xDAI for this example.

## Understanding Gas Costs

Typical gas costs on Gnosis Chiado (very low, usually <$0.001):

| Operation | Estimated Gas | Cost |
|-----------|---------------|------|
| Deploy Token | ~2,500,000 | ~0.0025 xDAI |
| Deploy Safe | ~300,000 | ~0.0003 xDAI |
| Mint Tokens | ~100,000 | ~0.0001 xDAI |
| Transfer (with Safe deploy) | ~500,000 | ~0.0005 xDAI |
| Transfer (Safe exists) | ~200,000 | ~0.0002 xDAI |
| Burn Tokens | ~100,000 | ~0.0001 xDAI |

**Total for this example**: ~0.004 xDAI

## Viewing Your Transactions

After running the example, you can view your transactions on Blockscout:

1. Copy your deployer address from the output
2. Visit: https://gnosis-chiado.blockscout.com/address/YOUR_ADDRESS
3. You'll see all transactions including:
   - Token deployment
   - Safe deployments
   - Mint/transfer/burn operations

## Why Gnosis Chiado?

Gnosis Chiado is an excellent testnet for Token Factory because:

- ✅ **Fast**: Block time of ~5 seconds
- ✅ **Cheap**: Extremely low gas costs
- ✅ **Reliable**: Stable network with good uptime
- ✅ **Easy faucet**: Simple to get test tokens
- ✅ **Production-like**: Very similar to Gnosis mainnet
- ✅ **Safe support**: All Safe contracts pre-deployed

## Contract Verification

The Token Factory can automatically verify your deployed contracts on Blockscout. Verified contracts show their source code publicly, making them more trustworthy and easier to interact with.

### How to Enable Verification

Blockscout verification works differently from Etherscan - it doesn't require an API key for public instances, but you can still use the ETHERSCAN_API_KEY environment variable for consistency:

1. **Set the Environment Variable** (optional for Blockscout):
   ```bash
   export ETHERSCAN_API_KEY="any_value"
   ```

2. **Run the Example**:
   ```bash
   deno run --allow-all run.ts
   ```

The contract will be automatically verified after deployment! You'll see output like:

```
Token deployed at 0x1234... (tx: 0xabcd...)
📝 Verifying contract on block explorer...
   ⏳ Verification submitted to Blockscout
✅ Contract verification submitted successfully
   Check status at: https://gnosis-chiado.blockscout.com/address/0x1234...#code
```

### What Gets Verified

When verification is enabled, the following are submitted to Blockscout:
- Contract source code (BurnableToken.sol)
- Compiler version and settings
- Constructor arguments (token name and symbol)
- Contract ABI (Application Binary Interface)

### Manual Verification on Blockscout

If automatic verification fails, you can verify manually:
1. Visit your contract on Blockscout: https://gnosis-chiado.blockscout.com
2. Click "Code" → "Verify & Publish"
3. Select "Via flattened source code"
4. Use these settings:
   - Compiler: v0.8.28+commit.7893614a
   - Optimization: No
   - License: MIT
   - EVM Version: paris

## Production Considerations

### Moving to Gnosis Mainnet

To use on Gnosis Mainnet:

```ts
const token = new Token({
  name: "My Community Token",
  symbol: "MCT",
  chain: "gnosis", // Changed from "gnosis_chiado"
});
```

**Gnosis Mainnet benefits:**
- Very low gas costs (much cheaper than Ethereum)
- Fast confirmations
- xDAI as native token (stable, easy to use)
- Strong DeFi ecosystem
- Proven scalability

### Security

1. **Private Key Management**:
   - Never commit `.privatekey` to version control
   - Use environment variables in production
   - Consider hardware wallets for mainnet

2. **Backup Key**:
   - Set `BACKUP_PRIVATE_KEY` for Safe wallet recovery
   - Store it separately from the primary key

## Troubleshooting

### "Insufficient funds" error

```
❌ Insufficient balance!
Current balance: 0 xDAI
Required: ~0.01 xDAI
```

**Solution**: Get test xDAI from the faucet:
https://faucet.gnosischain.com/?chain=chiado

### "Private key not found"

The script will automatically generate a private key if one doesn't exist.

### "Rate limit exceeded"

If you see RPC rate limiting:
- Wait a few minutes between runs
- Use an alternative RPC: https://rpc.chiado.gnosis.gateway.fm

### Transaction stuck/pending

- Check Blockscout for transaction status
- Chiado usually confirms in ~5 seconds
- If stuck, the network might be experiencing issues

## Next Steps

- Try modifying amounts and user identifiers
- Deploy your own token with custom name/symbol
- Test role management (addMinter, removeMinter)
- Explore transfer history on Blockscout
- Try the Base Sepolia or localhost examples

## Learn More

- [Gnosis Chain Documentation](https://docs.gnosischain.com/)
- [Gnosis Chiado Testnet](https://docs.gnosischain.com/about/networks/chiado)
- [Safe Documentation](https://docs.safe.global/)
- [Token Factory Documentation](../../README.md)
- [Block Explorer](https://gnosis-chiado.blockscout.com/)
