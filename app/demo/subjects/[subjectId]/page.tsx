import { DemoSubjectDetailView } from '@/components/demo/demo-subject-detail-view'

export default async function DemoSubjectDetailPage({
  params,
}: {
  params: Promise<{ subjectId: string }>
}) {
  const { subjectId } = await params
  return <DemoSubjectDetailView subjectId={subjectId} />
}
