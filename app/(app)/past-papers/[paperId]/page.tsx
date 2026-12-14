import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PaperDetailView } from '@/components/papers/paper-detail-view'
import { getPaperDetail } from '@/lib/actions/papers'

export async function generateMetadata(props: {
  params: Promise<{ paperId: string }>
}): Promise<Metadata> {
  const params = await props.params
  const paper = await getPaperDetail(params.paperId)
  return {
    title: paper ? `${paper.paper_code} · Past Papers` : 'Past Paper Details',
  }
}

export default async function PaperDetailPage(props: {
  params: Promise<{ paperId: string }>
}) {
  const params = await props.params
  const paper = await getPaperDetail(params.paperId)
  if (!paper) notFound()

  return (
    <PaperDetailView
      paper={paper}
      questions={paper.paper_question_attempts}
      backHref="/logs"
    />
  )
}
