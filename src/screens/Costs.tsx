import { useEffect, useState } from 'react'
import type { CostsSummary } from '../../shared/types.ts'
import { Skeleton } from '../components/Skeleton.tsx'
import { getCosts } from '../lib/api.ts'

const usd = (n: number) => `$${n.toFixed(n < 0.01 ? 5 : 3)}`

export function Costs({ onBack }: { onBack: () => void }) {
  const [costs, setCosts] = useState<CostsSummary | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    getCosts()
      .then((c) => current && setCosts(c))
      .catch((err: unknown) => current && setError((err as Error).message))
    return () => {
      current = false
    }
  }, [])

  return (
    <section className="card prose">
      <h2>Costs</h2>
      <p>
        Every sentence costs a little to listen to, translate and speak, so the app has daily
        limits. Counts reset at midnight UTC.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!costs && !error && <Skeleton />}
      {costs && (
        <>
          <h3>Today ({costs.day})</h3>
          <p>
            {costs.todayUsd === null
              ? 'No price is listed for the translation model, so no total is estimated.'
              : `Estimated spend today: about ${usd(costs.todayUsd)}, at list prices.`}
          </p>
          <table className="costs">
            <thead>
              <tr>
                <th scope="col">What</th>
                <th scope="col">Used today</th>
                <th scope="col">Daily limit</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Sentences</th>
                <td>{costs.today.sentences}</td>
                <td>
                  {costs.limits.sentencesTotal} in all ({costs.limits.sentencesPerUser} per account,{' '}
                  {costs.limits.sentencesAnonymous} without one)
                </td>
              </tr>
              <tr>
                <th scope="row">Recordings started</th>
                <td>{costs.today.recordings}</td>
                <td>{costs.limits.recordingsTotal}</td>
              </tr>
              <tr>
                <th scope="row">Say it meaning checks</th>
                <td>{costs.today.checks}</td>
                <td>{costs.limits.checksTotal}</td>
              </tr>
              <tr>
                <th scope="row">Proof conversation turns</th>
                <td>{costs.today.proofs}</td>
                <td>{costs.limits.proofsTotal}</td>
              </tr>
              <tr>
                <th scope="row">Examples generated</th>
                <td>{costs.today.examples}</td>
                <td>{costs.limits.examplesTotal}</td>
              </tr>
            </tbody>
          </table>
          <ul className="muted small why-limits">
            <li>
              Sentences have the lowest limit: each needs a recording, a translation and speech.
            </li>
            <li>
              Recordings are billed by the second even when no sentence follows, so they have their
              own limit.
            </li>
            <li>A meaning check is one short model call, so its limit is above sentences.</li>
            <li>
              A proof turn is one model call and one spoken line, with no translation, so it costs
              less than a sentence; a proof takes six turns, which is why its limit is higher.
            </li>
            <li>
              Examples are made once and shared with every visitor, so that limit only stops a loop.
            </li>
          </ul>

          <h3>Estimated cost of one spoken sentence</h3>
          <table className="costs">
            <thead>
              <tr>
                <th scope="col">Part</th>
                <th scope="col">Cost</th>
              </tr>
            </thead>
            <tbody>
              {costs.estimate.lines.map((l) => (
                <tr key={l.label}>
                  <th scope="row">{l.label}</th>
                  <td>{usd(l.usd)}</td>
                </tr>
              ))}
              <tr className="total">
                <th scope="row">Total</th>
                <td>{usd(costs.estimate.perSentenceUsd)}</td>
              </tr>
            </tbody>
          </table>
          <p className="muted small">
            Translation model: <code>{costs.estimate.modelId}</code>
            {costs.estimate.modelPriced ? '' : ' (no price listed, so it is left out of the total)'}
            .
          </p>
          <p className="muted small">
            This is an estimate from list prices dated {costs.estimate.priceDate}, for a six second
            recording and a short sentence, not a measured bill. A sentence typed instead of spoken
            skips the recording line.
          </p>
        </>
      )}
      <button className="btn" onClick={onBack}>
        Back
      </button>
    </section>
  )
}
