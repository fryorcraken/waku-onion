# waku-onion

Originator:

message
```
{
  "header": {
    "encryption_key": string,
    "ABI": object,
    "chain_id": number
  },
  "payload": APDU
}
```

```mermaid
sequenceDiagram
    Actor User
    User->>Originator: initiate transaction
    Originator->>User: Display visual cue and details (ABI, Chain id, transaction)
    User->>Originator: Send to Intermediary 1
    Originator->>Intermediary 1: encrypt(Pk1, message)
    Intermediary 1->>Intermediary 1: decrypt(pk1,message) & verify
    Intermediary 1->>User: Display visual cue and details (ABI, Chain id, transaction)
    User->>Intermediary 1: Send to Intermediary 2
    Intermediary 1->>Intermediary 2: encrypt(Pk2, message)
    Intermediary 2->>Intermediary 2: decrypt(pk2,message) & verify
    Intermediary 2->>User: Display visual cue and details (ABI, Chain id, transaction)
    User->>Intermediary 2: Submit
    Intermediary 2->>Master: encrypt(PkM, message)
    Master->>Master: decrypt(pkM,message) 
    Master->>Keycard: message
    Keycard->>Keycard: decrypt message, verify message
```