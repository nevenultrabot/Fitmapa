import Guide from '@/components/Guide';

export const metadata = {
  title: 'Kako radi | FitMapa',
  description: 'Kako se koristi FitMapa: uputstvo za vežbače i za personalne trenere.',
};

export default function UputstvoPage() {
  return (
    <div className="guide-page">
      <Guide id="uputstvo-stranica" />
    </div>
  );
}
