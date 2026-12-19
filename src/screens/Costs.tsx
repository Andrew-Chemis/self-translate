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
