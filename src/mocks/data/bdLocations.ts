/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface BdDistrict {
  name: string;
  upazilas: string[];
}

export interface BdDivision {
  name: string;
  districts: BdDistrict[];
}

export const BD_DIVISIONS: BdDivision[] = [
  {
    name: 'Dhaka',
    districts: [
      {
        name: 'Dhaka',
        upazilas: ['Dhanmondi', 'Uttara', 'Gulshan', 'Banani', 'Mirpur', 'Mohammadpur', 'Motijheel'],
      },
      {
        name: 'Gazipur',
        upazilas: ['Gazipur Sadar', 'Tongi', 'Kaliakair', 'Sreepur'],
      },
      {
        name: 'Narayanganj',
        upazilas: ['Narayanganj Sadar', 'Fatullah', 'Sonargaon', 'Rupganj'],
      },
    ],
  },
  {
    name: 'Chattogram',
    districts: [
      {
        name: 'Chattogram',
        upazilas: ['GEC / Panchlaish', 'Agrabad / Double Mooring', 'Halishahar', 'Nasirabad', 'Patenga'],
      },
      {
        name: "Cox's Bazar",
        upazilas: ["Cox's Bazar Sadar", 'Teknaf', 'Chakaria', 'Ramu'],
      },
      {
        name: 'Cumilla',
        upazilas: ['Cumilla Sadar', 'Daudkandi', 'Laksam'],
      },
    ],
  },
  {
    name: 'Sylhet',
    districts: [
      {
        name: 'Sylhet',
        upazilas: ['Sylhet Sadar', 'Zindabazar', 'Beanibazar', 'Golapganj'],
      },
      {
        name: 'Moulvibazar',
        upazilas: ['Moulvibazar Sadar', 'Sreemangal', 'Kulaura'],
      },
    ],
  },
  {
    name: 'Rajshahi',
    districts: [
      {
        name: 'Rajshahi',
        upazilas: ['Boalia', 'Motihar', 'Rajpara', 'Paba'],
      },
      {
        name: 'Bogura',
        upazilas: ['Bogura Sadar', 'Sherpur', 'Shajahanpur'],
      },
    ],
  },
  {
    name: 'Khulna',
    districts: [
      {
        name: 'Khulna',
        upazilas: ['Khulna Sadar', 'Sonadanga', 'Khalishpur', 'Daulatpur'],
      },
      {
        name: 'Jashore',
        upazilas: ['Jashore Sadar', 'Benapole', 'Jhikargachha'],
      },
    ],
  },
  {
    name: 'Barishal',
    districts: [
      {
        name: 'Barishal',
        upazilas: ['Barishal Sadar', 'Bakerganj', 'Banaripara'],
      },
    ],
  },
  {
    name: 'Rangpur',
    districts: [
      {
        name: 'Rangpur',
        upazilas: ['Rangpur Sadar', 'Mithapukur', 'Pirganj'],
      },
    ],
  },
  {
    name: 'Mymensingh',
    districts: [
      {
        name: 'Mymensingh',
        upazilas: ['Mymensingh Sadar', 'Trishal', 'Bhaluka'],
      },
    ],
  },
];
