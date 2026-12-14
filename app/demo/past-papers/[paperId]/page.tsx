import { DemoPaperDetailView } from '@/components/demo/demo-paper-detail-view'

export default async function DemoPaperDetailPage(props: {
  params: Promise<{ paperId: string }>
}) {
  const { paperId } = await props.params
  return <DemoPaperDetailView paperId={paperId} />
}
