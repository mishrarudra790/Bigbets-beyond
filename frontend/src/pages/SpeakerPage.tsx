import { Link, useParams } from 'react-router-dom';
import { SpeakerDetail } from '../components/sections/Speakers';
import { Async } from '../components/ui';
import { useFetch } from '../hooks/useFetch';
import type { Speaker } from '../types';

export default function SpeakerPage() {
  const { id } = useParams();
  const { data, loading, error, reload } = useFetch<Speaker>(`/speakers/${id}`);
  return (
    <div className="container-x max-w-3xl py-12">
      <Link to="/#speakers" className="text-sm text-neon">← All speakers</Link>
      <Async loading={loading} error={error} retry={reload}>
        {data && (
          <article className="glass mt-5 p-6 sm:p-8">
            <h1 className="mb-6 text-3xl font-semibold">{data.name}</h1>
            <SpeakerDetail speaker={data} />
          </article>
        )}
      </Async>
    </div>
  );
}
