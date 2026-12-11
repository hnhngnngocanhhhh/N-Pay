"""Local-only receipt integrity trial. Requires solders and solana-test-validator.

Read a private JSON snapshot on stdin: groupId, currency, posted N-Pay bill and
photoSha256 (null for a bill without a photo). Only the salted digest enters
the ledger. The trial discards its validator, signing key and nonce on exit.
"""

import base64
from contextlib import contextmanager
from copy import deepcopy
import hashlib
import hmac
import json
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

from solders.hash import Hash
from solders.instruction import AccountMeta, Instruction
from solders.keypair import Keypair
from solders.pubkey import Pubkey
from solders.transaction import Transaction


MEMO = Pubkey.from_string("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr")
RPC = "http://127.0.0.1:18899"


def receipt_memo(snapshot, nonce):
    bill = snapshot["bill"]
    if bill["status"] != "posted" or not bill.get("posted"):
        raise ValueError("Only posted bills can be sealed")
    if snapshot["currency"] != "VND" or len(nonce) != 32:
        raise ValueError("Invalid currency or nonce")
    if bill["total"] != sum(bill["shares"].values()):
        raise ValueError("Shares do not match the receipt total")
    image_hash = snapshot["photoSha256"]
    if (image_hash is not None) != bool(bill["photo"]):
        raise ValueError("Photo and fingerprint must match")
    if image_hash is not None and len(bytes.fromhex(image_hash)) != 32:
        raise ValueError("Expected a SHA-256 photo fingerprint")
    canonical = json.dumps(snapshot, ensure_ascii=False, sort_keys=True,
                           separators=(",", ":"), allow_nan=False).encode("utf-8")
    digest = hashlib.sha256(b"npay.receipt.v1\0" + nonce + canonical).hexdigest()
    return ("npay:receipt:v1:" + digest).encode("ascii")


def rpc(method, *params):
    request = urllib.request.Request(
        RPC, headers={"Content-Type": "application/json"},
        data=json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode(),
    )
    with urllib.request.urlopen(request, timeout=4) as response:
        result = json.load(response)
    if "error" in result:
        raise RuntimeError(f"{method}: {result['error']}")
    return result["result"]


@contextmanager
def validator(issuer):
    binary = shutil.which("solana-test-validator")
    if not binary:
        raise SystemExit("Install solana-test-validator to run this trial")
    with tempfile.TemporaryDirectory(prefix="npay-proof-") as directory:
        process = subprocess.Popen(
            [binary, "--ledger", str(Path(directory) / "ledger"), "--mint", str(issuer),
             "--bind-address", "127.0.0.1", "--rpc-port", "18899", "--faucet-port", "18902",
             "--gossip-port", "18903", "--dynamic-port-range", "18904-18936", "--quiet"],
            cwd=directory, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        try:
            deadline = time.monotonic() + 35
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    raise RuntimeError("Local validator stopped. Check ports 18899–18936.")
                try:
                    if (rpc("getHealth") == "ok" and rpc("getSlot", {"commitment": "confirmed"}) >= 3
                            and rpc("getBalance", str(issuer))["value"] > 0):
                        program = rpc("getAccountInfo", str(MEMO), {"encoding": "base64"})["value"]
                        if not program or not program["executable"]:
                            raise ValueError("The validator does not include the SPL Memo program")
                        break
                except (OSError, RuntimeError):
                    pass
                time.sleep(0.3)
            else:
                raise RuntimeError("Local validator with the expected genesis account did not start")
            yield
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


def seal(snapshot, nonce, key):
    memo = receipt_memo(snapshot, nonce)
    block = rpc("getLatestBlockhash", {"commitment": "confirmed"})["value"]
    instruction = Instruction(MEMO, memo, [AccountMeta(key.pubkey(), True, False)])
    tx = Transaction.new_signed_with_payer(
        [instruction], key.pubkey(), [key], Hash.from_string(block["blockhash"])
    )
    signature = rpc("sendTransaction", base64.b64encode(bytes(tx)).decode(),
                    {"encoding": "base64", "preflightCommitment": "confirmed"})
    if signature != str(tx.signatures[0]):
        raise RuntimeError("RPC returned a different transaction signature")
    return signature


def finalized_transaction(signature):
    return rpc("getTransaction", signature, {"encoding": "base64", "commitment": "finalized",
                                            "maxSupportedTransactionVersion": 0})


def matches(record, signature, issuer, snapshot, nonce):
    if not record or not record.get("meta") or record["meta"]["err"] is not None:
        return False
    raw, encoding = record["transaction"]
    if encoding != "base64":
        return False
    tx = Transaction.from_bytes(base64.b64decode(raw, validate=True))
    tx.verify()
    msg = tx.message
    if (len(tx.signatures) != 1 or str(tx.signatures[0]) != signature or
            msg.account_keys[0] != issuer or len(msg.instructions) != 1):
        return False
    ix = msg.instructions[0]
    return (msg.account_keys[ix.program_id_index] == MEMO and bytes(ix.accounts) == b"\0" and
            hmac.compare_digest(bytes(ix.data), receipt_memo(snapshot, nonce)))


def trial(snapshot):
    issuer = Keypair()
    nonce = secrets.token_bytes(32)
    with validator(issuer.pubkey()):
        start = time.monotonic()
        signature = seal(snapshot, nonce, issuer)
        record = finalized_transaction(signature)
        deadline = start + 75
        while record is None and time.monotonic() < deadline:
            time.sleep(0.5)
            record = finalized_transaction(signature)
        if record is None:
            raise RuntimeError("Transaction did not reach finalized commitment")
        elapsed = time.monotonic() - start

        def check(data, *, signer=issuer.pubkey(), salt=nonce):
            return matches(record, signature, signer, data, salt)

        changed = deepcopy(snapshot)
        payer = changed["bill"]["payer"]
        changed["bill"]["total"] += 1
        changed["bill"]["adjustment"] += 1
        changed["bill"]["shares"][payer] = changed["bill"]["shares"].get(payer, 0) + 1
        checks = {
            "original_matches": check(snapshot),
            "one_dong_change_rejected": not check(changed),
            "wrong_issuer_rejected": not check(snapshot, signer=Keypair().pubkey()),
            "different_nonce_rejected": not check(snapshot, salt=secrets.token_bytes(32)),
            "missing_transaction_unverified": not matches(None, signature, issuer.pubkey(), snapshot, nonce),
        }
        if len(snapshot["bill"]["people"]) >= 2:
            switched = deepcopy(snapshot)
            shares = switched["bill"]["shares"]
            source = next(person for person, n in shares.items() if n > 0)
            dest = next(person for person in switched["bill"]["people"] if person != source)
            shares[source] -= 1
            shares[dest] = shares.get(dest, 0) + 1
            checks["different_split_same_total_rejected"] = not check(switched)
        if snapshot["photoSha256"]:
            changed_photo = dict(snapshot, photoSha256=hashlib.sha256(b"different image").hexdigest())
            checks["different_photo_rejected"] = not check(changed_photo)
        draft = deepcopy(snapshot)
        draft["bill"]["status"] = "choosing"
        try:
            receipt_memo(draft, nonce)
        except ValueError:
            checks["draft_rejected"] = True
        else:
            checks["draft_rejected"] = False
        if not all(checks.values()):
            raise RuntimeError(f"Failed checks: {[k for k, ok in checks.items() if not ok]}")
        return {"network": "local validator", "commitment": "finalized", "slot": record["slot"],
                "signature": signature, "fee_lamports": record["meta"]["fee"],
                "finalized_seconds": round(elapsed, 2), "checks": checks}


if __name__ == "__main__":
    print(json.dumps(trial(json.loads(sys.stdin.buffer.read())), indent=2))
