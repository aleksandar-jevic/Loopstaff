import type { CreateTrainDto } from './dto';
import type { TrainKind } from './timetable.types';

const train = (
  code: string,
  name: string,
  kind: TrainKind,
  engine: string,
  from: string,
  to: string,
  depart: string,
): CreateTrainDto => {
  const [hours, minutes] = depart.split(':').map(Number);
  return { code, name, kind, engine, from, to, depart: hours * 60 + minutes };
};

/** An October Saturday, nearly finished: two conflicts are left for the planner to sort out. */
export const SEED_TRAINS: CreateTrainDto[] = [
  train('1U', 'Morning Milk', 'diesel', 'D21 Curlew', 'TARN', 'FELL', '08:30'),
  train('2D', 'Early Bird', 'diesel', 'D21 Curlew', 'FELL', 'TARN', '09:35'),
  train('3U', 'The Fellsman', 'steam', 'No. 7 Rowena', 'TARN', 'FELL', '10:15'),
  train('4D', 'Moorland Belle', 'steam', 'No. 12 Juniper', 'FELL', 'TARN', '10:36'),
  train('5G', 'Quarry Goods', 'goods', 'D8 Bracken', 'TARN', 'GILL', '11:20'),
  train('6D', 'The Heron', 'steam', 'No. 7 Rowena', 'FELL', 'TARN', '11:50'),
  train('7U', 'Lunch Express', 'steam', 'No. 12 Juniper', 'TARN', 'FELL', '12:00'),
  train('8G', 'Empty Wagons', 'goods', 'D8 Bracken', 'GILL', 'TARN', '13:00'),
  train('9D', 'Village Flyer', 'steam', 'No. 12 Juniper', 'FELL', 'TARN', '14:00'),
  train('10U', 'Afternoon Tea', 'steam', 'No. 7 Rowena', 'TARN', 'FELL', '14:05'),
  train('11U', 'School Special', 'diesel', 'D21 Curlew', 'TARN', 'FELL', '15:30'),
  train('12D', 'Golden Hour', 'steam', 'No. 7 Rowena', 'FELL', 'TARN', '15:48'),
  train('13D', 'Last Train Home', 'diesel', 'D21 Curlew', 'FELL', 'TARN', '17:15'),
];
