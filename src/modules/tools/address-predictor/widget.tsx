"use client";

import { useId, useState } from "react";
import { Choice, type CommonStrings, FieldError, LinkButton, Panel, ValueRow, inputClass } from "../shared/ui";
import { type PredictError, predictCreate, predictCreate2 } from "./predict";

export interface AddressPredictorStrings {
  method: string;
  create: string;
  create2: string;
  deployer: string;
  nonce: string;
  nonceHelp: string;
  factory: string;
  salt: string;
  saltHelp: string;
  codeIs: string;
  initCode: string;
  initCodeHash: string;
  codeLabel: string;
  hashLabel: string;
  result: string;
  resultNote: string;
  usedSalt: string;
  usedHash: string;
  errors: Record<PredictError, string>;
  note: string;
  local: string;
}

type Method = "create" | "create2";
type CodeIs = "init-code" | "init-code-hash";

// Examples: a documented CREATE case (deployer nonce 0) and EIP-1014's first CREATE2 test vector.
const EXAMPLE_CREATE = { from: "0x6ac7ea33f8831ea9dcc53393aaa88b25a785dbf0", nonce: "0" };
const EXAMPLE_CREATE2 = { factory: "0x0000000000000000000000000000000000000000", salt: "0x00", code: "0x00" };

export function AddressPredictor({ strings, common }: { strings: AddressPredictorStrings; common: CommonStrings }) {
  const id = useId();
  const [method, setMethod] = useState<Method>("create");
  const [from, setFrom] = useState("");
  const [nonce, setNonce] = useState("");
  const [factory, setFactory] = useState("");
  const [salt, setSalt] = useState("");
  const [code, setCode] = useState("");
  const [codeIs, setCodeIs] = useState<CodeIs>("init-code");

  const filled = method === "create" ? from.trim() && nonce.trim() : factory.trim() && salt.trim() && code.trim();
  const result = !filled
    ? null
    : method === "create"
      ? predictCreate(from, nonce)
      : predictCreate2(factory, salt, code, codeIs);

  const field = (
    key: string,
    label: string,
    value: string,
    set: (v: string) => void,
    opts: { help?: string; placeholder?: string; area?: boolean } = {},
  ) => (
    <div>
      <label htmlFor={`${id}-${key}`} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {opts.area ? (
        <textarea
          id={`${id}-${key}`}
          rows={3}
          value={value}
          dir="ltr"
          spellCheck={false}
          autoComplete="off"
          placeholder={opts.placeholder}
          onChange={(e) => set(e.target.value)}
          className={`${inputClass} technical resize-y text-sm`}
        />
      ) : (
        <input
          id={`${id}-${key}`}
          value={value}
          dir="ltr"
          spellCheck={false}
          autoComplete="off"
          inputMode={key === "nonce" ? "numeric" : undefined}
          placeholder={opts.placeholder}
          aria-describedby={opts.help ? `${id}-${key}-help` : undefined}
          onChange={(e) => set(e.target.value)}
          className={`${inputClass} technical`}
        />
      )}
      {opts.help && (
        <p id={`${id}-${key}-help`} className="mt-1 text-xs text-muted-foreground">
          {opts.help}
        </p>
      )}
    </div>
  );

  return (
    <Panel>
      <Choice
        name={`${id}-method`}
        legend={strings.method}
        value={method}
        onChange={setMethod}
        options={[
          { value: "create", label: strings.create },
          { value: "create2", label: strings.create2 },
        ]}
      />
      <div className="mt-3 grid gap-4">
        {method === "create" ? (
          <>
            {field("from", strings.deployer, from, setFrom, { placeholder: "0x…" })}
            {field("nonce", strings.nonce, nonce, setNonce, { help: strings.nonceHelp, placeholder: "0" })}
          </>
        ) : (
          <>
            {field("factory", strings.factory, factory, setFactory, { placeholder: "0x…" })}
            {field("salt", strings.salt, salt, setSalt, { help: strings.saltHelp, placeholder: "0x…" })}
            <Choice
              name={`${id}-code-is`}
              legend={strings.codeIs}
              value={codeIs}
              onChange={setCodeIs}
              options={[
                { value: "init-code", label: strings.initCode },
                { value: "init-code-hash", label: strings.initCodeHash },
              ]}
            />
            {field("code", codeIs === "init-code" ? strings.codeLabel : strings.hashLabel, code, setCode, {
              placeholder: "0x…",
              area: codeIs === "init-code",
            })}
          </>
        )}
      </div>
      <FieldError id={`${id}-error`}>{result && !result.ok ? strings.errors[result.error] : ""}</FieldError>

      {result?.ok && (
        <div className="mt-5 border-t border-border pt-5" aria-live="polite" data-testid="predicted-address">
          <dl>
            <ValueRow label={strings.result} value={result.address} note={strings.resultNote} common={common} />
            {result.salt && <ValueRow label={strings.usedSalt} value={result.salt} common={common} />}
            {result.initCodeHash && <ValueRow label={strings.usedHash} value={result.initCodeHash} common={common} />}
          </dl>
        </div>
      )}

      <p className="mt-4 text-sm text-muted-foreground">{strings.note}</p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-sm text-muted-foreground">{strings.local}</p>
        <div className="flex gap-4">
          <LinkButton
            onClick={() => {
              if (method === "create") {
                setFrom(EXAMPLE_CREATE.from);
                setNonce(EXAMPLE_CREATE.nonce);
              } else {
                setFactory(EXAMPLE_CREATE2.factory);
                setSalt(EXAMPLE_CREATE2.salt);
                setCode(EXAMPLE_CREATE2.code);
                setCodeIs("init-code");
              }
            }}
          >
            {common.example}
          </LinkButton>
          <LinkButton
            onClick={() => {
              setFrom("");
              setNonce("");
              setFactory("");
              setSalt("");
              setCode("");
            }}
          >
            {common.clear}
          </LinkButton>
        </div>
      </div>
    </Panel>
  );
}
