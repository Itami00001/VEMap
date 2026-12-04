import { newspaperCoverUrl } from '../services/api'

export default function NewspaperCover({ id }: { id: string }) {
  return <div className="atlas-pdf-thumb" aria-hidden="true">
    <span>PDF</span>
    <img src={newspaperCoverUrl(id)} alt="" loading="lazy" decoding="async" fetchPriority="low"
      onError={(event) => { event.currentTarget.hidden = true }} />
  </div>
}
