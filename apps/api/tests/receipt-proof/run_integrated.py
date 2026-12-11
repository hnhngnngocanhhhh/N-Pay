"""Run the deployed API code and the browser against a private, disposable Solana network."""
import base64
import os
from pathlib import Path
import subprocess
import sys
from solders.keypair import Keypair
from solana_trial import validator, rpc, RPC


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[4]
    key = Keypair()
    with validator(key.pubkey()):
        env = {**os.environ, "NPAY_PROOF_TEST_RPC": RPC,
               "NPAY_PROOF_TEST_GENESIS": rpc("getGenesisHash"),
               "NPAY_PROOF_TEST_SEED": base64.b64encode(key.secret()).decode()}
        subprocess.run(["node", "--test", "apps/api/tests/receipt-proofs.test.js"],
                       cwd=root, env=env, check=True)
        if "--api-only" not in sys.argv:
            subprocess.run(["node", "apps/api/tests/browser.mjs"], cwd=root, env=env, check=True)
