import { getOfficialProfileUrl, type Person } from './data';

export default function OfficialProfileLink({ person }: { person: Pick<Person, 'images' | 'profileUrl'> }) {
  const url = getOfficialProfileUrl(person);
  return url ? <a href={url} target="_blank" rel="noopener noreferrer">公式プロフィール</a> : null;
}
