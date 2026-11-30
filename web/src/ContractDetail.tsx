import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  confirmSubmission,
  createSubmission,
  declineSubmission,
  getContractSubmissions,
  sendChatMessage,
  toggleInterest,
  type Contract,
  type Material,
  type Member,
  type Resource,
  type Submission,
} from './api';
import QualitySlider from './QualitySlider';
import { qualityAt } from './quality';
import { fromDisplayQty, isScu, qtyLabel, toDisplayQty } from './units';

type Props = {
  contract: Contract;
  unitType: string;
  materials: Material[];
  resources: Resource[];
  current: Member | null;
  members: Member[];
  onChanged: () => void;
  onClose: () => void;
};

/**
 * One contract opened up: show interest, submit an offer (which opens a chat with the requester),
 * and, for the requester, confirm the in-game hand-over so the delivered amount comes off the contract.
 */
export default function ContractDetail({ contract, unitType, materials, resources, current, members, onChanged, onClose }: Props) {
  const [subs, setSubs] = useState<Submission[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showOffer, setShowOffer] = useState(false);

  const name = (id: string) => members.find((m) => m.id === id)?.name ?? id;
  const mine = current?.id === contract.postedByMemberId;
  const interested = contract.interestedMemberIds ?? [];
  const iAmInterested = current ? interested.includes(current.id) : false;
  const open = contract.status === 'Open';
  const per = isScu(unitType) ? 'SCU' : 'unit';

  const reload = () =>
    getContractSubmissions(contract.id)
      .then(setSubs)
      .catch((e: Error) => setError(e.message));

  // Keep the chats fresh while the panel is open.
  useEffect(() => {
    void reload();
    const t = window.setInterval(() => void reload(), 4000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contract.id]);

  const act = (fn: () => Promise<unknown>) =>
    fn()
      .then(() => {
        setError(null);
        onChanged();
        return reload();
      })
      .catch((e: Error) => setError(e.message));

  // The requester sees every offer; a supplier only sees their own.
  const visible = subs.filter((s) => mine || s.supplierMemberId === current?.id);
  const pending = subs.filter((s) => s.status === 'Pending').length;

  return (
    <div className="contract-detail">
      <div className="demand-detail-head">
        <h3>
          {contract.material} {contract.hot && <span className="badge hot-badge">HOT</span>}
        </h3>
      </div>
      <p>
        {qtyLabel(contract.quantity, unitType)} still needed · {contract.minQuality > 0 ? `${contract.minQuality}+ quality` : 'any quality'} ·{' '}
        {contract.rewardPerUnit ? `${contract.rewardPerUnit.toLocaleString()} aUEC per ${per}` : 'reward by agreement'}
      </p>
      {contract.notes && <p className="muted">{contract.notes}</p>}
      <p className="muted">
        Posted by {name(contract.postedByMemberId)} · {interested.length} actively looking
        {interested.length > 0 && `: ${interested.map(name).join(', ')}`} · {pending} open offer{pending === 1 ? '' : 's'}
      </p>
      {error && <p className="error">{error}</p>}

      {current && !mine && open && (
        <div className="contract-actions">
          <button type="button" className={iAmInterested ? 'on' : ''} onClick={() => act(() => toggleInterest(contract.id, current.id))}>
            {iAmInterested ? "✓ I'm looking (tap to undo)" : "I'm looking for this"}
          </button>
          <button type="button" onClick={() => setShowOffer((s) => !s)}>{showOffer ? 'Hide offer form' : 'Submit an offer'}</button>
        </div>
      )}
      {!current && <p className="muted">Pick who you are viewing as (top right) to respond.</p>}

      {showOffer && current && !mine && open && (
        <OfferForm
          contract={contract}
          unitType={unitType}
          materials={materials}
          resources={resources}
          member={current}
          onSent={() => {
            setShowOffer(false);
            onChanged();
            void reload();
          }}
          onError={setError}
        />
      )}

      {visible.length > 0 && <h4 className="detail-band-title">{mine ? 'Offers on your request' : 'Your offers'}</h4>}
      {visible.map((s) => (
        <Chat key={s.id} sub={s} unitType={unitType} current={current} name={name} act={act} />
      ))}
    </div>
  );
}

function OfferForm(props: {
  contract: Contract;
  unitType: string;
  materials: Material[];
  resources: Resource[];
  member: Member;
  onSent: () => void;
  onError: (m: string) => void;
}) {
  const { contract, unitType } = props;
  const [qty, setQty] = useState(String(toDisplayQty(contract.quantity, unitType)));
  const [price, setPrice] = useState(contract.rewardPerUnit ? String(contract.rewardPerUnit) : '');
  const [position, setPosition] = useState(Math.max(500, contract.minQuality));
  const [message, setMessage] = useState('');

  const matName = props.resources.find((r) => r.name === contract.material)?.material ?? contract.material;
  const tiers = (props.materials.find((m) => m.name === matName)?.tiers ?? []).filter((t) => t.quality > (contract.material === 'Torite' ? 650 : 500));
  const quality = tiers.length > 0 ? qualityAt(position, tiers) : position;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    createSubmission(contract.id, {
      supplierMemberId: props.member.id,
      quantity: fromDisplayQty(Number(qty), unitType),
      quality,
      pricePerUnit: price ? Number(price) : null,
      message: message.trim() || null,
    })
      .then(props.onSent)
      .catch((err: Error) => props.onError(err.message));
  };

  return (
    <form className="contract-form offer-form" onSubmit={submit}>
      <label>
        {isScu(unitType) ? 'cSCU you can supply' : 'Units you can supply'}
        <input type="number" min="1" step="1" value={qty} onChange={(e) => setQty(e.target.value)} />
      </label>
      <label>
        aUEC per {isScu(unitType) ? 'SCU' : 'unit'}
        <input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="agree in chat" />
      </label>
      <div className="band-slider">
        <div className="band-readout"><b>Your quality: {quality}</b>{quality < contract.minQuality && <span className="error"> · below the {contract.minQuality}+ asked for</span>}</div>
        <QualitySlider position={position} tiers={tiers} label={contract.material} onChange={setPosition} />
      </div>
      <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="First message: where / when can you meet?" />
      <button type="submit">Submit and open chat</button>
    </form>
  );
}

function Chat(props: {
  sub: Submission;
  unitType: string;
  current: Member | null;
  name: (id: string) => string;
  act: (fn: () => Promise<unknown>) => Promise<unknown>;
}) {
  const { sub, unitType, current, name, act } = props;
  const [text, setText] = useState('');
  const [received, setReceived] = useState(String(toDisplayQty(sub.quantity, unitType)));
  const endRef = useRef<HTMLDivElement | null>(null);
  const isRequester = current?.id === sub.requesterMemberId;
  const involved = isRequester || current?.id === sub.supplierMemberId;
  const pending = sub.status === 'Pending';

  const send = () => {
    const t = text.trim();
    if (!t || !current) return;
    setText('');
    void act(() => sendChatMessage(sub.id, current.id, t));
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [sub.messages.length]);

  return (
    <div className={`chat chat-${sub.status.toLowerCase()}`}>
      <div className="chat-head">
        <b>{name(sub.supplierMemberId)}</b> offers {qtyLabel(sub.quantity, unitType)}
        {sub.quality ? ` at ${sub.quality}Q` : ''}
        {sub.pricePerUnit ? ` for ${sub.pricePerUnit.toLocaleString()} aUEC/${isScu(unitType) ? 'SCU' : 'unit'}` : ''}
        <span className="chat-status">{sub.status}</span>
      </div>
      <div className="chat-log">
        {sub.messages.length === 0 && <span className="muted">No messages yet. Agree where to meet, how much and the payment.</span>}
        {sub.messages.map((m, i) => (
          <div key={i} className={`chat-line${m.memberId === current?.id ? ' me' : ''}`}>
            <small>{name(m.memberId)} · {new Date(m.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</small>
            <span>{m.text}</span>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {pending && involved && current && (
        <form
          className="chat-input"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e: { key: string; preventDefault: () => void }) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Message… (Enter to send)"
            enterKeyHint="send"
          />
          <button type="submit">Send</button>
        </form>
      )}
      {pending && involved && current && (
        <div className="contract-actions">
          {isRequester && (
            <>
              <label className="chat-received">
                Received ({isScu(unitType) ? 'cSCU' : 'units'})
                <input type="number" min="1" step="1" value={received} onChange={(e) => setReceived(e.target.value)} />
              </label>
              <button
                type="button"
                onClick={() => void act(() => confirmSubmission(sub.id, current.id, fromDisplayQty(Number(received), unitType)))}
              >
                Confirm hand-over
              </button>
            </>
          )}
          <button type="button" onClick={() => void act(() => declineSubmission(sub.id, current.id))}>
            {isRequester ? 'Decline' : 'Cancel my offer'}
          </button>
        </div>
      )}
      {sub.status === 'Confirmed' && <p className="muted small">Delivered {qtyLabel(sub.quantity, unitType)} · taken off the contract.</p>}
    </div>
  );
}
