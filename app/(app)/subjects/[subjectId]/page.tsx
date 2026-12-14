import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getSubjectDetail } from '@/lib/actions/subjects'
import SubjectDetailView from '@/components/subjects/subject-detail-view'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ subjectId: string }>
}): Promise<Metadata> {
  const { subjectId } = await params
  const data = await getSubjectDetail(subjectId)
  return { title: data?.subject.name ?? 'Subject' }
}

export default async function SubjectDetailPage({
  params,
}: {
  params: Promise<{ subjectId: string }>
}) {
  const { subjectId } = await params
  const data = await getSubjectDetail(subjectId)
  if (!data) notFound()

  return <SubjectDetailView data={data} />
}
